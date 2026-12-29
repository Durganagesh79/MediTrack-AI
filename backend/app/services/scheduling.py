from datetime import date, datetime, timedelta, timezone
import smtplib
from email.message import EmailMessage
from typing import Optional
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session

from app.config import settings
from app.models.models import (
    Alert,
    CaregiverLink,
    DoseLog,
    Medication,
    MedicationSchedule,
    Notification,
    Profile,
)


def classify_time_slot(hour: int) -> str:
    if 5 <= hour < 12:
        return "morning"
    if 12 <= hour < 17:
        return "afternoon"
    if 17 <= hour < 21:
        return "evening"
    return "night"


def _safe_zone(tz_name: Optional[str]) -> ZoneInfo:
    try:
        return ZoneInfo(tz_name or "Asia/Kolkata")
    except Exception:
        return ZoneInfo("Asia/Kolkata")


def ensure_dose_logs_for_range(
    db: Session,
    patient_id: str,
    range_start: date,
    range_end: date,
) -> list[DoseLog]:
    """Materialize DoseLog rows for active schedules across [range_start, range_end] without duplicating."""
    schedules = (
        db.query(MedicationSchedule)
        .join(Medication, Medication.id == MedicationSchedule.medication_id)
        .filter(
            MedicationSchedule.patient_id == patient_id,
            MedicationSchedule.is_active == True,  # noqa: E712
            Medication.status == "active",
        )
        .all()
    )

    if not schedules:
        return []

    created_any = False
    cur = range_start
    while cur <= range_end:
        weekday_idx = cur.weekday()  # 0=Mon..6=Sun
        for sched in schedules:
            if cur < sched.start_date:
                continue
            if sched.end_date and cur > sched.end_date:
                continue
            if sched.days_of_week and weekday_idx not in sched.days_of_week:
                continue

            tz = _safe_zone(sched.timezone)
            for t_str in (sched.scheduled_times or []):
                try:
                    hh, mm = map(int, t_str.split(":"))
                except Exception:
                    continue
                local_dt = datetime(cur.year, cur.month, cur.day, hh, mm, tzinfo=tz)
                utc_dt = local_dt.astimezone(timezone.utc)

                existing = (
                    db.query(DoseLog)
                    .filter(
                        DoseLog.schedule_id == sched.id,
                        DoseLog.scheduled_at == utc_dt,
                    )
                    .first()
                )
                if not existing:
                    db.add(
                        DoseLog(
                            patient_id=patient_id,
                            medication_id=sched.medication_id,
                            schedule_id=sched.id,
                            scheduled_at=utc_dt,
                            local_date=cur,
                            time_slot=classify_time_slot(hh),
                            status="PENDING",
                        )
                    )
                    created_any = True
        cur += timedelta(days=1)

    if created_any:
        db.commit()

    return (
        db.query(DoseLog)
        .filter(
            DoseLog.patient_id == patient_id,
            DoseLog.local_date >= range_start,
            DoseLog.local_date <= range_end,
        )
        .order_by(DoseLog.scheduled_at.asc())
        .all()
    )


def _send_email_if_configured(to_email: str, subject: str, body: str) -> str:
    if not settings.is_smtp_configured:
        return "skipped_unconfigured"
    try:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = settings.SMTP_FROM_EMAIL
        msg["To"] = to_email
        msg.set_content(body)
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
            server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return "sent"
    except Exception:
        return "failed"


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def process_missed_doses_and_escalations(
    db: Session,
    patient_id: Optional[str] = None,
    now_utc: Optional[datetime] = None,
) -> dict:
    """
    1. Automatically classify past-due PENDING doses beyond grace_period_minutes as MISSED.
       Never marks future doses as missed.
    2. Generates follow-up patient notification when grace period expires.
    3. Escalates to authorised caregivers once escalation_delay_minutes is reached, preventing duplicates.
    """
    now = now_utc or datetime.now(timezone.utc)

    pending_query = (
        db.query(DoseLog, MedicationSchedule, Medication, Profile)
        .join(MedicationSchedule, MedicationSchedule.id == DoseLog.schedule_id)
        .join(Medication, Medication.id == DoseLog.medication_id)
        .join(Profile, Profile.id == DoseLog.patient_id)
        .filter(DoseLog.status == "PENDING")
    )
    if patient_id:
        pending_query = pending_query.filter(DoseLog.patient_id == patient_id)

    marked_missed = 0
    follow_ups_created = 0
    for dose, sched, med, patient in pending_query.all():
        sched_utc = _as_utc(dose.scheduled_at)
        # Never classify future doses as missed
        if sched_utc >= now:
            continue
        grace_cutoff = sched_utc + timedelta(minutes=sched.grace_period_minutes or 60)
        if now >= grace_cutoff:
            dose.status = "MISSED"
            dose.confirmed_via = "auto_missed"
            marked_missed += 1

            # Patient follow-up reminder (deduplicated)
            f_key = f"followup_{dose.id}"
            if not db.query(Notification).filter(Notification.dedup_key == f_key).first():
                lang = patient.preferred_language or "en"
                if lang == "te":
                    title = f"డోస్ మిస్ అయింది: {med.name}"
                    msg = f"{med.name} ({med.strength or ''}) షెడ్యూల్ సమయం దాటింది. దయచేసి మీ షెడ్యూల్ చూసుకోండి."
                else:
                    title = f"Follow-up Reminder: {med.name}"
                    msg = f"Your scheduled dose of {med.name} ({med.strength or 'as prescribed'}) was not confirmed within the grace period."
                db.add(
                    Notification(
                        user_id=patient.id,
                        patient_id=patient.id,
                        channel="in_app",
                        category="follow_up",
                        title=title,
                        message=msg,
                        language=lang,
                        dedup_key=f_key,
                    )
                )
                follow_ups_created += 1

    db.flush()

    # Caregiver escalation for MISSED doses exceeding escalation_delay_minutes
    missed_query = (
        db.query(DoseLog, MedicationSchedule, Medication, Profile)
        .join(MedicationSchedule, MedicationSchedule.id == DoseLog.schedule_id)
        .join(Medication, Medication.id == DoseLog.medication_id)
        .join(Profile, Profile.id == DoseLog.patient_id)
        .filter(DoseLog.status == "MISSED")
    )
    if patient_id:
        missed_query = missed_query.filter(DoseLog.patient_id == patient_id)

    escalations_created = 0
    for dose, sched, med, patient in missed_query.all():
        sched_utc = _as_utc(dose.scheduled_at)
        links = (
            db.query(CaregiverLink)
            .filter(
                CaregiverLink.patient_id == patient.id,
                CaregiverLink.status == "accepted",
                CaregiverLink.receive_missed_alerts == True,  # noqa: E712
                CaregiverLink.caregiver_id.isnot(None),
            )
            .all()
        )
        for link in links:
            delay_mins = max(
                link.escalation_delay_minutes or 120,
                sched.escalation_threshold_minutes or 120,
            )
            if now < sched_utc + timedelta(minutes=delay_mins):
                continue

            dedup_key = f"esc_{dose.id}_{link.caregiver_id}"
            if db.query(Alert).filter(Alert.dedup_key == dedup_key).first():
                continue

            alert_title = f"Missed Dose Escalation: {med.name}"
            alert_msg = (
                f"{patient.full_name} has an unconfirmed {dose.time_slot} dose of "
                f"{med.name} ({med.strength or ''}) scheduled on {dose.local_date}. "
                "Note: MediTrack AI is an adherence-support tool, not an emergency service."
            )
            db.add(
                Alert(
                    patient_id=patient.id,
                    caregiver_id=link.caregiver_id,
                    dose_log_id=dose.id,
                    medication_id=med.id,
                    alert_type="missed_dose_escalation",
                    severity="high",
                    title=alert_title,
                    message=alert_msg,
                    status="active",
                    dedup_key=dedup_key,
                )
            )

            caregiver = db.query(Profile).filter(Profile.id == link.caregiver_id).first()
            email_status = "not_applicable"
            if caregiver and caregiver.email:
                email_status = _send_email_if_configured(
                    caregiver.email,
                    f"[MediTrack AI] {alert_title}",
                    alert_msg,
                )

            notif_key = f"notif_{dedup_key}"
            if not db.query(Notification).filter(Notification.dedup_key == notif_key).first():
                db.add(
                    Notification(
                        user_id=link.caregiver_id,
                        patient_id=patient.id,
                        channel="in_app",
                        category="escalation",
                        title=alert_title,
                        message=alert_msg,
                        language=(caregiver.preferred_language if caregiver else "en") or "en",
                        email_status=email_status,
                        dedup_key=notif_key,
                    )
                )
            escalations_created += 1

    db.commit()
    return {
        "marked_missed": marked_missed,
        "follow_ups_created": follow_ups_created,
        "escalations_created": escalations_created,
    }
