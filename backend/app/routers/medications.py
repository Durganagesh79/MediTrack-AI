from datetime import date, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import Alert, Medication, MedicationSchedule, Profile, RefillRecord
from app.schemas.schemas import MedicationCreate, MedicationUpdate, RefillRequest
from app.utils.security import get_current_user, verify_patient_read_access, verify_patient_write_access

router = APIRouter(prefix="/api/medications", tags=["Medications & Inventory"])


def _serialize_medication(med: Medication, schedules: list[MedicationSchedule]) -> dict:
    daily_doses = 0.0
    for s in schedules:
        if s.is_active:
            times_per_day = len(s.scheduled_times or [])
            if s.days_of_week:
                daily_doses += times_per_day * (len(s.days_of_week) / 7.0)
            else:
                daily_doses += times_per_day

    daily_units = daily_doses * (med.units_per_dose or 1.0)
    est_days_left: Optional[int] = None
    est_runout_date: Optional[str] = None
    if daily_units > 0:
        est_days_left = int(med.current_stock // daily_units)
        est_runout_date = (date.today() + timedelta(days=est_days_left)).isoformat()

    is_low_stock = med.status == "active" and med.current_stock <= med.refill_threshold
    return {
        "id": med.id,
        "patient_id": med.patient_id,
        "prescription_id": med.prescription_id,
        "name": med.name,
        "generic_name": med.generic_name,
        "strength": med.strength,
        "form": med.form,
        "dosage_instructions": med.dosage_instructions,
        "units_per_dose": med.units_per_dose,
        "current_stock": med.current_stock,
        "initial_stock": med.initial_stock,
        "refill_threshold": med.refill_threshold,
        "status": med.status,
        "notes": med.notes,
        "is_low_stock": is_low_stock,
        "estimated_days_remaining": est_days_left,
        "estimated_runout_date": est_runout_date,
        "created_at": med.created_at.isoformat(),
        "updated_at": med.updated_at.isoformat(),
    }


@router.get("")
def list_medications(
    patient_id: Optional[str] = Query(None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = patient_id or current_user.id
    verify_patient_read_access(db, current_user, target_id)

    meds = (
        db.query(Medication)
        .filter(Medication.patient_id == target_id)
        .order_by(Medication.created_at.desc())
        .all()
    )
    results = []
    for m in meds:
        scheds = db.query(MedicationSchedule).filter(MedicationSchedule.medication_id == m.id).all()
        results.append(_serialize_medication(m, scheds))
    return {"medications": results}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_medication(
    payload: MedicationCreate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_patient_write_access(current_user, current_user.id)

    init_stock = payload.initial_stock if payload.initial_stock is not None else payload.current_stock
    med = Medication(
        patient_id=current_user.id,
        prescription_id=payload.prescription_id,
        name=payload.name.strip(),
        generic_name=payload.generic_name.strip() if payload.generic_name else None,
        strength=payload.strength.strip() if payload.strength else None,
        form=payload.form,
        dosage_instructions=payload.dosage_instructions.strip(),
        units_per_dose=payload.units_per_dose,
        current_stock=payload.current_stock,
        initial_stock=init_stock,
        refill_threshold=payload.refill_threshold,
        notes=payload.notes,
        status="active",
    )
    db.add(med)
    db.flush()

    db.add(
        RefillRecord(
            patient_id=current_user.id,
            medication_id=med.id,
            change_type="initial",
            quantity_delta=payload.current_stock,
            stock_after=payload.current_stock,
            notes="Initial medication stock recorded",
        )
    )
    db.commit()
    db.refresh(med)
    return _serialize_medication(med, [])


@router.patch("/{med_id}")
def update_medication(
    med_id: str,
    payload: MedicationUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = db.query(Medication).filter(Medication.id == med_id).first()
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")
    verify_patient_write_access(current_user, med.patient_id)

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(med, field, value)

    if payload.status in ("paused", "discontinued"):
        scheds = db.query(MedicationSchedule).filter(MedicationSchedule.medication_id == med.id).all()
        for s in scheds:
            s.is_active = False

    db.commit()
    db.refresh(med)
    scheds = db.query(MedicationSchedule).filter(MedicationSchedule.medication_id == med.id).all()
    return _serialize_medication(med, scheds)


@router.delete("/{med_id}")
def delete_medication(
    med_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = db.query(Medication).filter(Medication.id == med_id).first()
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")
    verify_patient_write_access(current_user, med.patient_id)

    db.delete(med)
    db.commit()
    return {"message": "Medication deleted successfully"}


@router.post("/{med_id}/refill")
def record_refill(
    med_id: str,
    payload: RefillRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Explicit patient-confirmed refill; never assumes refill without confirmation."""
    med = db.query(Medication).filter(Medication.id == med_id).first()
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")
    verify_patient_write_access(current_user, med.patient_id)

    med.current_stock = round(med.current_stock + payload.quantity_added, 2)
    db.add(
        RefillRecord(
            patient_id=current_user.id,
            medication_id=med.id,
            change_type="refill",
            quantity_delta=payload.quantity_added,
            stock_after=med.current_stock,
            notes=payload.notes or "Patient confirmed refill",
        )
    )

    if med.current_stock > med.refill_threshold:
        active_stock_alerts = (
            db.query(Alert)
            .filter(
                Alert.medication_id == med.id,
                Alert.alert_type == "low_stock",
                Alert.status == "active",
            )
            .all()
        )
        for al in active_stock_alerts:
            al.status = "resolved"

    db.commit()
    db.refresh(med)
    scheds = db.query(MedicationSchedule).filter(MedicationSchedule.medication_id == med.id).all()
    return _serialize_medication(med, scheds)


@router.get("/{med_id}/inventory")
def get_inventory_history(
    med_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    med = db.query(Medication).filter(Medication.id == med_id).first()
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")
    verify_patient_read_access(db, current_user, med.patient_id)

    scheds = db.query(MedicationSchedule).filter(MedicationSchedule.medication_id == med.id).all()
    records = (
        db.query(RefillRecord)
        .filter(RefillRecord.medication_id == med.id)
        .order_by(RefillRecord.created_at.desc())
        .limit(50)
        .all()
    )
    return {
        "medication": _serialize_medication(med, scheds),
        "history": [
            {
                "id": r.id,
                "change_type": r.change_type,
                "quantity_delta": r.quantity_delta,
                "stock_after": r.stock_after,
                "notes": r.notes,
                "created_at": r.created_at.isoformat(),
            }
            for r in records
        ],
    }
