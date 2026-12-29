from datetime import date, datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import (
    Alert,
    CaregiverLink,
    DoseLog,
    Medication,
    Notification,
    Profile,
    RefillRecord,
)
from app.schemas.schemas import DoseActionRequest
from app.services.scheduling import process_missed_doses_and_escalations
from app.utils.security import get_current_user, verify_patient_read_access, verify_patient_write_access

router = APIRouter(prefix="/api/doses", tags=["Dose Tracking"])


def _trigger_low_stock_alerts(db: Session, med: Medication, patient: Profile) -> None:
    if med.current_stock > med.refill_threshold:
        return

    p_key = f"low_stock_patient_{med.id}_{int(med.current_stock)}"
    if not db.query(Notification).filter(Notification.dedup_key == p_key).first():
        db.add(
            Notification(
                user_id=patient.id,
                patient_id=patient.id,
                channel="in_app",
                category="stock",
                title=f"Low Stock Warning: {med.name}",
                message=f"Only {med.current_stock:g} unit(s) of {med.name} remaining (threshold: {med.refill_threshold:g}). Please plan a refill.",
                language=patient.preferred_language or "en",
                dedup_key=p_key,
            )
        )

    links = (
        db.query(CaregiverLink)
        .filter(
            CaregiverLink.patient_id == patient.id,
            CaregiverLink.status == "accepted",
            CaregiverLink.receive_stock_alerts == True,  # noqa: E712
            CaregiverLink.caregiver_id.isnot(None),
        )
        .all()
    )
    for link in links:
        dedup_key = f"low_stock_{med.id}_{link.caregiver_id}"
        existing_alert = (
            db.query(Alert)
            .filter(Alert.dedup_key == dedup_key, Alert.status == "active")
            .first()
        )
        if not existing_alert:
            # Make unique key per active alert cycle if resolved previously
            cycle_key = f"{dedup_key}_{int(med.current_stock)}"
            if not db.query(Alert).filter(Alert.dedup_key == cycle_key).first():
                db.add(
                    Alert(
                        patient_id=patient.id,
                        caregiver_id=link.caregiver_id,
                        medication_id=med.id,
                        alert_type="low_stock",
                        severity="warning",
                        title=f"Low Stock Alert: {med.name}",
                        message=f"{patient.full_name} has {med.current_stock:g} unit(s) of {med.name} remaining (threshold: {med.refill_threshold:g}).",
                        status="active",
                        dedup_key=cycle_key,
                    )
                )


@router.post("/{dose_id}/take")
def confirm_dose_taken(
    dose_id: str,
    payload: DoseActionRequest = DoseActionRequest(),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    dose = db.query(DoseLog).filter(DoseLog.id == dose_id).first()
    if not dose:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dose log not found")
    verify_patient_write_access(current_user, dose.patient_id)

    if dose.status == "TAKEN":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This scheduled dose has already been confirmed as taken.",
        )

    med = db.query(Medication).filter(Medication.id == dose.medication_id).first()
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")

    now = datetime.now(timezone.utc)
    dose.status = "TAKEN"
    dose.confirmed_at = now
    dose.confirmed_via = payload.confirmed_via
    if payload.notes:
        dose.notes = payload.notes

    # Decrement medicine stock safely
    units = med.units_per_dose or 1.0
    delta = min(med.current_stock, units)
    med.current_stock = round(max(0.0, med.current_stock - units), 2)

    db.add(
        RefillRecord(
            patient_id=current_user.id,
            medication_id=med.id,
            change_type="dose_taken",
            quantity_delta=-delta,
            stock_after=med.current_stock,
            dose_log_id=dose.id,
            notes=f"Confirmed dose via {payload.confirmed_via}",
        )
    )

    _trigger_low_stock_alerts(db, med, current_user)
    db.commit()
    db.refresh(dose)
    db.refresh(med)

    return {
        "id": dose.id,
        "status": dose.status,
        "confirmed_at": dose.confirmed_at.isoformat(),
        "confirmed_via": dose.confirmed_via,
        "medication_stock_after": med.current_stock,
        "is_low_stock": med.current_stock <= med.refill_threshold,
    }


@router.post("/{dose_id}/skip")
def mark_dose_skipped(
    dose_id: str,
    payload: DoseActionRequest = DoseActionRequest(),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    dose = db.query(DoseLog).filter(DoseLog.id == dose_id).first()
    if not dose:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dose log not found")
    verify_patient_write_access(current_user, dose.patient_id)

    if dose.status == "TAKEN":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot mark an already taken dose as skipped.",
        )
    if dose.status == "SKIPPED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This dose is already marked as skipped.",
        )

    dose.status = "SKIPPED"
    dose.confirmed_at = datetime.now(timezone.utc)
    dose.confirmed_via = payload.confirmed_via
    dose.notes = payload.notes
    # Stock is intentionally NOT decremented for skipped doses
    db.commit()
    db.refresh(dose)

    return {
        "id": dose.id,
        "status": dose.status,
        "confirmed_at": dose.confirmed_at.isoformat(),
        "notes": dose.notes,
    }


@router.get("/history")
def get_dose_history(
    days: int = Query(30, ge=1, le=365),
    status_filter: Optional[str] = Query(None, alias="status"),
    patient_id: Optional[str] = Query(None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = patient_id or current_user.id
    verify_patient_read_access(db, current_user, target_id)

    since = date.today() - timedelta(days=days - 1)
    q = (
        db.query(DoseLog, Medication)
        .join(Medication, Medication.id == DoseLog.medication_id)
        .filter(DoseLog.patient_id == target_id, DoseLog.local_date >= since)
    )
    if status_filter:
        q = q.filter(DoseLog.status == status_filter.upper())

    rows = q.order_by(DoseLog.scheduled_at.desc()).limit(300).all()
    return {
        "history": [
            {
                "id": dl.id,
                "medication_id": dl.medication_id,
                "medication_name": med.name,
                "strength": med.strength,
                "scheduled_at": dl.scheduled_at.isoformat(),
                "local_date": dl.local_date.isoformat(),
                "time_slot": dl.time_slot,
                "status": dl.status,
                "confirmed_at": dl.confirmed_at.isoformat() if dl.confirmed_at else None,
                "confirmed_via": dl.confirmed_via,
                "notes": dl.notes,
            }
            for dl, med in rows
        ]
    }


@router.post("/process-missed")
def trigger_missed_dose_processing(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = current_user.id if current_user.role == "patient" else None
    result = process_missed_doses_and_escalations(db, patient_id=target_id)
    return result
