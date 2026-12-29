from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session

from app.models.models import DoseLog, Medication, Profile


EXCLUSION_POLICY = (
    "Adherence % = (Taken Eligible Doses / (Taken + Missed Doses)) × 100. "
    "Patient-recorded SKIPPED doses and unresolved future PENDING doses are excluded from the denominator "
    "and reported separately."
)


def _compute_window_stats(logs: list[DoseLog]) -> dict:
    taken = sum(1 for d in logs if d.status == "TAKEN")
    missed = sum(1 for d in logs if d.status == "MISSED")
    skipped = sum(1 for d in logs if d.status == "SKIPPED")
    pending = sum(1 for d in logs if d.status == "PENDING")
    eligible = taken + missed
    pct = round((taken / eligible) * 100, 1) if eligible > 0 else None
    return {
        "adherence_percentage": pct,
        "taken_doses": taken,
        "missed_doses": missed,
        "skipped_doses": skipped,
        "pending_doses": pending,
        "eligible_doses": eligible,
        "has_data": eligible > 0,
    }


def compute_consistency_badges(all_logs: list[DoseLog]) -> list[dict]:
    """Compute real gamification badges strictly from confirmed TAKEN dose history."""
    by_day = defaultdict(list)
    for d in all_logs:
        if d.status in ("TAKEN", "MISSED"):
            by_day[d.local_date].append(d.status)

    sorted_days = sorted(by_day.keys())
    current_streak = 0
    best_streak = 0
    perfect_days = 0

    for day in sorted_days:
        statuses = by_day[day]
        if statuses and all(s == "TAKEN" for s in statuses):
            perfect_days += 1
            current_streak += 1
            best_streak = max(best_streak, current_streak)
        else:
            current_streak = 0

    total_taken = sum(1 for d in all_logs if d.status == "TAKEN")
    total_eligible = sum(1 for d in all_logs if d.status in ("TAKEN", "MISSED"))
    overall_pct = (total_taken / total_eligible * 100) if total_eligible > 0 else 0.0

    return [
        {
            "id": "first_week",
            "title": "First Week Completed",
            "description": "Recorded at least 7 days of confirmed medication adherence.",
            "earned": len(sorted_days) >= 7 and total_taken >= 7,
            "progress": min(len(sorted_days), 7),
            "target": 7,
        },
        {
            "id": "seven_day_streak",
            "title": "Seven-Day Consistency",
            "description": "Completed 7 consecutive days without a missed eligible dose.",
            "earned": best_streak >= 7,
            "progress": min(best_streak, 7),
            "target": 7,
        },
        {
            "id": "monthly_progress",
            "title": "Monthly Progress",
            "description": "Confirmed 30 or more scheduled doses on time or within grace period.",
            "earned": total_taken >= 30,
            "progress": min(total_taken, 30),
            "target": 30,
        },
        {
            "id": "consistency_champion",
            "title": "Consistency Champion",
            "description": "Maintained ≥90% overall adherence across at least 14 eligible doses.",
            "earned": total_eligible >= 14 and overall_pct >= 90.0,
            "progress": round(overall_pct, 1),
            "target": 90,
        },
    ]


def calculate_patient_adherence(db: Session, patient_id: str) -> dict:
    patient = db.query(Profile).filter(Profile.id == patient_id).first()
    try:
        tz = ZoneInfo((patient.timezone if patient else None) or "Asia/Kolkata")
    except Exception:
        tz = ZoneInfo("Asia/Kolkata")

    today_local = datetime.now(tz).date()
    week_start = today_local - timedelta(days=6)
    month_start = today_local - timedelta(days=29)

    all_logs = (
        db.query(DoseLog)
        .filter(DoseLog.patient_id == patient_id)
        .order_by(DoseLog.local_date.asc(), DoseLog.scheduled_at.asc())
        .all()
    )

    today_logs = [d for d in all_logs if d.local_date == today_local]
    weekly_logs = [d for d in all_logs if week_start <= d.local_date <= today_local]
    monthly_logs = [d for d in all_logs if month_start <= d.local_date <= today_local]

    # Daily trend for last 14 days
    trend_days = []
    for offset in range(13, -1, -1):
        d = today_local - timedelta(days=offset)
        day_logs = [x for x in all_logs if x.local_date == d]
        w = _compute_window_stats(day_logs)
        trend_days.append(
            {
                "date": d.isoformat(),
                "adherence_percentage": w["adherence_percentage"],
                "taken": w["taken_doses"],
                "missed": w["missed_doses"],
                "skipped": w["skipped_doses"],
            }
        )

    # Time-slot breakdown
    slot_summary = {}
    for slot in ("morning", "afternoon", "evening", "night"):
        slot_logs = [d for d in all_logs if d.time_slot == slot]
        slot_summary[slot] = _compute_window_stats(slot_logs)

    # Per-medication adherence
    meds = db.query(Medication).filter(Medication.patient_id == patient_id).all()
    med_breakdown = []
    for med in meds:
        m_logs = [d for d in all_logs if d.medication_id == med.id]
        stats = _compute_window_stats(m_logs)
        med_breakdown.append(
            {
                "medication_id": med.id,
                "name": med.name,
                "strength": med.strength,
                **stats,
            }
        )

    return {
        "patient_id": patient_id,
        "timezone": str(tz),
        "today": _compute_window_stats(today_logs),
        "weekly": _compute_window_stats(weekly_logs),
        "monthly": _compute_window_stats(monthly_logs),
        "overall": _compute_window_stats(all_logs),
        "daily_trend": trend_days,
        "slot_breakdown": slot_summary,
        "medication_breakdown": med_breakdown,
        "badges": compute_consistency_badges(all_logs),
        "exclusion_policy": EXCLUSION_POLICY,
    }
