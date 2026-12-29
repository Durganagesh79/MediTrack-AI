from datetime import date, datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import DoseLog, Medication, MedicationSchedule, Profile
from app.schemas.schemas import ScheduleCreate, ScheduleUpdate
from app.services.scheduling import ensure_dose_logs_for_range, process_missed_doses_and_escalations
from app.utils.security import get_current_user, verify_patient_read_access, verify_patient_write_access

router = APIRouter(prefix="/api/schedules", tags=["Medication Scheduling"])


def _voice_prompt(med_name: str, strength: Optional[str], lang: str) -> str:
    if lang == "te":
        return f"మీ {med_name} {strength or ''} మందులు తీసుకునే సమయం అయింది. దయచేసి మీ షెడ్యూల్ చూడండి."
    return f"It is time to check your scheduled medication: {med_name} {strength or ''}."


def _serialize_dose(dl: DoseLog, med: Medication, tz: ZoneInfo, lang: str) -> dict:
    sched_utc = dl.scheduled_at if dl.scheduled_at.tzinfo else dl.scheduled_at.replace(tzinfo=timezone.utc)
    local_dt = sched_utc.astimezone(tz)
    return {
        "id": dl.id,
        "medication_id": dl.medication_id,
        "schedule_id": dl.schedule_id,
        "medication_name": med.name,
        "strength": med.strength,
        "dosage_instructions": med.dosage_instructions,
        "units_per_dose": med.units_per_dose,
        "current_stock": med.current_stock,
        "scheduled_at": sched_utc.isoformat(),
        "local_date": dl.local_date.isoformat(),
        "local_time": local_dt.strftime("%H:%M"),
        "local_time_label": local_dt.strftime("%I:%M %p"),
        "time_slot": dl.time_slot,
        "status": dl.status,
        "confirmed_at": dl.confirmed_at.isoformat() if dl.confirmed_at else None,
        "confirmed_via": dl.confirmed_via,
        "notes": dl.notes,
        "voice_prompt": _voice_prompt(med.name, med.strength, lang),
    }


@router.get("")
def list_schedules(
    patient_id: Optional[str] = Query(None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = patient_id or current_user.id
    verify_patient_read_access(db, current_user, target_id)

    rows = (
        db.query(MedicationSchedule, Medication)
        .join(Medication, Medication.id == MedicationSchedule.medication_id)
        .filter(MedicationSchedule.patient_id == target_id)
        .order_by(MedicationSchedule.created_at.desc())
        .all()
    )
    return {
        "schedules": [
            {
                "id": s.id,
                "medication_id": s.medication_id,
                "medication_name": m.name,
                "strength": m.strength,
                "medication_status": m.status,
                "frequency_type": s.frequency_type,
                "scheduled_times": s.scheduled_times,
                "days_of_week": s.days_of_week,
                "start_date": s.start_date.isoformat(),
                "end_date": s.end_date.isoformat() if s.end_date else None,
                "timezone": s.timezone,
                "grace_period_minutes": s.grace_period_minutes,
                "escalation_threshold_minutes": s.escalation_threshold_minutes,
                "is_active": s.is_active,
            }
            for s, m in rows
        ]
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_schedule(
    payload: ScheduleCreate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_patient_write_access(current_user, current_user.id)
    med = db.query(Medication).filter(Medication.id == payload.medication_id, Medication.patient_id == current_user.id).first()
    if not med:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found")
    if payload.end_date and payload.end_date < payload.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="End date cannot be earlier than start date")

    sched = MedicationSchedule(
        patient_id=current_user.id,
        medication_id=med.id,
        frequency_type=payload.frequency_type,
        scheduled_times=payload.scheduled_times,
        days_of_week=payload.days_of_week,
        start_date=payload.start_date,
        end_date=payload.end_date,
        timezone=payload.timezone or current_user.timezone,
        grace_period_minutes=payload.grace_period_minutes,
        escalation_threshold_minutes=payload.escalation_threshold_minutes,
        is_active=True,
    )
    db.add(sched)
    db.commit()
    db.refresh(sched)

    try:
        tz = ZoneInfo(sched.timezone)
    except Exception:
        tz = ZoneInfo("Asia/Kolkata")
    today_local = datetime.now(tz).date()
    ensure_dose_logs_for_range(db, current_user.id, today_local, today_local)

    return {
        "id": sched.id,
        "medication_id": sched.medication_id,
        "scheduled_times": sched.scheduled_times,
        "start_date": sched.start_date.isoformat(),
        "end_date": sched.end_date.isoformat() if sched.end_date else None,
        "is_active": sched.is_active,
    }


@router.patch("/{schedule_id}")
def update_schedule(
    schedule_id: str,
    payload: ScheduleUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sched = db.query(MedicationSchedule).filter(MedicationSchedule.id == schedule_id).first()
    if not sched:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
    verify_patient_write_access(current_user, sched.patient_id)

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(sched, field, value)
    if payload.is_active is False:
        sched.paused_at = datetime.now(timezone.utc)
    elif payload.is_active is True:
        sched.paused_at = None

    db.commit()
    db.refresh(sched)
    return {"id": sched.id, "is_active": sched.is_active, "scheduled_times": sched.scheduled_times}


@router.delete("/{schedule_id}")
def delete_schedule(
    schedule_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sched = db.query(MedicationSchedule).filter(MedicationSchedule.id == schedule_id).first()
    if not sched:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
    verify_patient_write_access(current_user, sched.patient_id)
    db.delete(sched)
    db.commit()
    return {"message": "Schedule deleted"}


@router.get("/today")
def get_today_schedule(
    patient_id: Optional[str] = Query(None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = patient_id or current_user.id
    patient = verify_patient_read_access(db, current_user, target_id)

    try:
        tz = ZoneInfo(patient.timezone or "Asia/Kolkata")
    except Exception:
        tz = ZoneInfo("Asia/Kolkata")
    today_local = datetime.now(tz).date()

    logs = ensure_dose_logs_for_range(db, target_id, today_local, today_local)
    process_missed_doses_and_escalations(db, patient_id=target_id)
    logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == target_id, DoseLog.local_date == today_local)
        .order_by(DoseLog.scheduled_at.asc())
        .all()
    )

    med_map = {m.id: m for m in db.query(Medication).filter(Medication.patient_id == target_id).all()}
    lang = patient.preferred_language or "en"

    serialized = [_serialize_dose(dl, med_map[dl.medication_id], tz, lang) for dl in logs if dl.medication_id in med_map]
    now_utc = datetime.now(timezone.utc)
    upcoming = [d for d in serialized if d["status"] == "PENDING" and datetime.fromisoformat(d["scheduled_at"]) >= now_utc]
    completed = [d for d in serialized if d["status"] in ("TAKEN", "SKIPPED")]

    return {
        "date": today_local.isoformat(),
        "timezone": str(tz),
        "doses": serialized,
        "upcoming": upcoming,
        "completed": completed,
    }


@router.get("/calendar")
def get_calendar_schedule(
    view: str = Query("weekly", pattern="^(daily|weekly|monthly)$"),
    target_date: Optional[date] = Query(None),
    patient_id: Optional[str] = Query(None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = patient_id or current_user.id
    patient = verify_patient_read_access(db, current_user, target_id)
    try:
        tz = ZoneInfo(patient.timezone or "Asia/Kolkata")
    except Exception:
        tz = ZoneInfo("Asia/Kolkata")

    anchor = target_date or datetime.now(tz).date()
    if view == "daily":
        start_d, end_d = anchor, anchor
    elif view == "weekly":
        start_d = anchor - timedelta(days=anchor.weekday())
        end_d = start_d + timedelta(days=6)
    else:
        start_d = anchor.replace(day=1)
        next_month = (start_d.replace(day=28) + timedelta(days=4)).replace(day=1)
        end_d = next_month - timedelta(days=1)

    ensure_dose_logs_for_range(db, target_id, start_d, end_d)
    process_missed_doses_and_escalations(db, patient_id=target_id)

    logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == target_id, DoseLog.local_date >= start_d, DoseLog.local_date <= end_d)
        .order_by(DoseLog.scheduled_at.asc())
        .all()
    )
    med_map = {m.id: m for m in db.query(Medication).filter(Medication.patient_id == target_id).all()}
    lang = patient.preferred_language or "en"

    return {
        "view": view,
        "start_date": start_d.isoformat(),
        "end_date": end_d.isoformat(),
        "doses": [_serialize_dose(dl, med_map[dl.medication_id], tz, lang) for dl in logs if dl.medication_id in med_map],
    }
