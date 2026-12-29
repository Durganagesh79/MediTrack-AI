from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Optional
import numpy as np
from sklearn.linear_model import LogisticRegression
from sqlalchemy.orm import Session

from app.models.models import DoseLog, RiskPrediction


PROTOTYPE_DISCLAIMER = (
    "Adherence-support estimate only. Thresholds (0-29 Low, 30-59 Moderate, 60-100 High) are "
    "transparent prototype scoring rules, not a clinical diagnosis. Never alter medication dosage, "
    "timing, or treatment without consulting a qualified healthcare professional."
)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_behaviour_and_risk(db: Session, patient_id: str, persist: bool = True) -> dict:
    """
    Explainable predictive missed-dose engine + behavioural analytics profile.
    Deterministic rule-based scoring with optional scikit-learn prototype trend calibration
    when >= 20 resolved doses exist.
    """
    logs = (
        db.query(DoseLog)
        .filter(
            DoseLog.patient_id == patient_id,
            DoseLog.status.in_(["TAKEN", "MISSED", "SKIPPED"]),
        )
        .order_by(DoseLog.scheduled_at.asc())
        .all()
    )

    eligible = [d for d in logs if d.status in ("TAKEN", "MISSED")]
    total_eligible = len(eligible)

    if total_eligible == 0:
        result = {
            "patient_id": patient_id,
            "has_sufficient_data": False,
            "risk_score": 0,
            "risk_category": "Low",
            "engine_type": "explainable_rule_v1",
            "contributing_factors": [],
            "explanation": "No resolved dose history recorded yet. Confirm or track doses over time to unlock personalised adherence risk estimates.",
            "suggested_action": "Follow your scheduled medication reminders and confirm each dose after taking it.",
            "disclaimer": PROTOTYPE_DISCLAIMER,
            "behaviour_profile": {
                "most_missed_slot": None,
                "most_consistent_slot": None,
                "weekday_adherence": None,
                "weekend_adherence": None,
                "recent_trend_delta": None,
                "consecutive_misses": 0,
                "slot_heatmap": [],
                "insights": ["Start logging your daily doses to build your personalised adherence behaviour profile."],
            },
            "optional_ml_prototype": {
                "available": False,
                "reason": "Requires at least 20 resolved doses (taken/missed) to fit a prototype logistic regression trend check.",
            },
        }
        return result

    taken_count = sum(1 for d in eligible if d.status == "TAKEN")
    missed_count = sum(1 for d in eligible if d.status == "MISSED")
    miss_rate = missed_count / total_eligible

    # 1. Historical miss frequency (0 - 30 pts)
    freq_points = min(30, round(miss_rate * 60))

    # 2. Time-slot analysis
    slot_stats = {}
    for slot in ("morning", "afternoon", "evening", "night"):
        s_logs = [d for d in eligible if d.time_slot == slot]
        if s_logs:
            s_taken = sum(1 for d in s_logs if d.status == "TAKEN")
            s_missed = sum(1 for d in s_logs if d.status == "MISSED")
            s_adh = round(s_taken / len(s_logs) * 100, 1)
            slot_stats[slot] = {
                "slot": slot,
                "total": len(s_logs),
                "taken": s_taken,
                "missed": s_missed,
                "adherence_percentage": s_adh,
                "miss_rate": s_missed / len(s_logs),
            }

    most_missed_slot = None
    most_consistent_slot = None
    slot_points = 0
    if slot_stats:
        most_missed = max(slot_stats.values(), key=lambda x: (x["miss_rate"], x["missed"]))
        most_consistent = max(slot_stats.values(), key=lambda x: (x["adherence_percentage"], x["taken"]))
        if most_missed["missed"] > 0:
            most_missed_slot = most_missed["slot"]
            slot_points = min(20, round(most_missed["miss_rate"] * 30))
        most_consistent_slot = most_consistent["slot"]

    # 3. Recent 7 days vs previous window trend
    now_utc = datetime.now(timezone.utc)
    recent_cutoff = now_utc - timedelta(days=7)
    prior_cutoff = now_utc - timedelta(days=21)
    recent_logs = [d for d in eligible if _as_utc(d.scheduled_at) >= recent_cutoff]
    prior_logs = [d for d in eligible if prior_cutoff <= _as_utc(d.scheduled_at) < recent_cutoff]

    recent_adh = (
        sum(1 for d in recent_logs if d.status == "TAKEN") / len(recent_logs) * 100
        if recent_logs
        else None
    )
    prior_adh = (
        sum(1 for d in prior_logs if d.status == "TAKEN") / len(prior_logs) * 100
        if prior_logs
        else None
    )
    trend_delta = round(recent_adh - prior_adh, 1) if (recent_adh is not None and prior_adh is not None) else None

    trend_points = 0
    if trend_delta is not None and trend_delta < -5:
        trend_points = min(15, round(abs(trend_delta) * 0.5))
    elif recent_adh is not None and recent_adh < 75:
        trend_points = min(15, round((100 - recent_adh) * 0.3))

    # 4. Consecutive missed doses (trailing and max)
    trailing_misses = 0
    for d in reversed(eligible):
        if d.status == "MISSED":
            trailing_misses += 1
        else:
            break
    consec_points = min(20, trailing_misses * 8)

    # 5. Weekday vs Weekend pattern
    weekday_logs = [d for d in eligible if d.local_date.weekday() < 5]
    weekend_logs = [d for d in eligible if d.local_date.weekday() >= 5]
    wkday_adh = round(sum(1 for d in weekday_logs if d.status == "TAKEN") / len(weekday_logs) * 100, 1) if weekday_logs else None
    wkend_adh = round(sum(1 for d in weekend_logs if d.status == "TAKEN") / len(weekend_logs) * 100, 1) if weekend_logs else None

    weekend_points = 0
    if wkday_adh is not None and wkend_adh is not None and abs(wkday_adh - wkend_adh) >= 12:
        weekend_points = 10

    # 6. Reminder response delay (average delay > 30 mins among taken doses)
    delays = []
    for d in eligible:
        if d.status == "TAKEN" and d.confirmed_at:
            diff_min = (_as_utc(d.confirmed_at) - _as_utc(d.scheduled_at)).total_seconds() / 60.0
            if diff_min >= 0:
                delays.append(diff_min)
    avg_delay_mins = round(sum(delays) / len(delays), 1) if delays else 0.0
    delay_points = 5 if avg_delay_mins > 35 else 0

    risk_score = max(0, min(100, freq_points + slot_points + trend_points + consec_points + weekend_points + delay_points))
    if risk_score <= 29:
        risk_category = "Low"
    elif risk_score <= 59:
        risk_category = "Moderate"
    else:
        risk_category = "High"

    factors = [
        {
            "factor": "Historical Missed-Dose Rate",
            "points": freq_points,
            "max_points": 30,
            "detail": f"{missed_count} missed out of {total_eligible} eligible doses ({round(miss_rate * 100, 1)}%).",
        },
        {
            "factor": "Time-Slot Vulnerability",
            "points": slot_points,
            "max_points": 20,
            "detail": (
                f"Highest miss concentration in the {most_missed_slot} slot ({slot_stats[most_missed_slot]['adherence_percentage']}% adherence)."
                if most_missed_slot
                else "No specific time-slot vulnerability detected yet."
            ),
        },
        {
            "factor": "Recent Adherence Trend",
            "points": trend_points,
            "max_points": 15,
            "detail": (
                f"7-day adherence changed by {trend_delta:+.1f}% compared to prior period."
                if trend_delta is not None
                else f"Recent 7-day adherence is {round(recent_adh, 1)}%."
                if recent_adh is not None
                else "Insufficient multi-week history for trend comparison."
            ),
        },
        {
            "factor": "Consecutive Missed Doses",
            "points": consec_points,
            "max_points": 20,
            "detail": f"{trailing_misses} consecutive recent missed dose(s).",
        },
        {
            "factor": "Weekday vs Weekend Variance",
            "points": weekend_points,
            "max_points": 10,
            "detail": (
                f"Weekday {wkday_adh}% vs Weekend {wkend_adh}%."
                if wkday_adh is not None and wkend_adh is not None
                else "Need both weekday and weekend records to compare."
            ),
        },
        {
            "factor": "Reminder Response Latency",
            "points": delay_points,
            "max_points": 5,
            "detail": f"Average confirmation delay is {avg_delay_mins} minutes.",
        },
    ]

    # Build personalised explanation and non-clinical adherence-support suggestion
    explanations = []
    if most_missed_slot:
        explanations.append(
            f"Your historical data indicates repeated unconfirmed {most_missed_slot} doses "
            f"({slot_stats[most_missed_slot]['missed']} missed)."
        )
    if trailing_misses >= 2:
        explanations.append(f"There are {trailing_misses} consecutive unconfirmed doses recently.")
    if wkday_adh is not None and wkend_adh is not None and wkend_adh + 10 < wkday_adh:
        explanations.append(f"Weekend adherence ({wkend_adh}%) is lower than weekday adherence ({wkday_adh}%).")
    if not explanations:
        explanations.append(
            f"Your overall adherence across {total_eligible} eligible doses is {round(taken_count / total_eligible * 100, 1)}%."
        )

    if risk_category == "High":
        suggested_action = (
            f"Consider enabling an extra follow-up reminder for your {most_missed_slot or 'vulnerable'} time slot "
            "and reviewing your caregiver escalation delay settings."
        )
    elif risk_category == "Moderate":
        suggested_action = (
            f"An additional reminder 15 minutes after your {most_missed_slot or 'scheduled'} dose time "
            "or keeping medicines near a daily routine cue may help improve consistency."
        )
    else:
        suggested_action = "Your current routine is consistent. Keep confirming doses promptly to maintain your streak."

    # Heatmap by day-of-week x time_slot
    heatmap_counts = defaultdict(lambda: {"taken": 0, "missed": 0})
    day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    for d in eligible:
        key = (day_names[d.local_date.weekday()], d.time_slot)
        if d.status == "TAKEN":
            heatmap_counts[key]["taken"] += 1
        else:
            heatmap_counts[key]["missed"] += 1

    heatmap = []
    for day_name in day_names:
        row = {"day": day_name}
        for slot in ("morning", "afternoon", "evening", "night"):
            c = heatmap_counts[(day_name, slot)]
            tot = c["taken"] + c["missed"]
            row[slot] = round(c["taken"] / tot * 100, 1) if tot > 0 else None
            row[f"{slot}_missed"] = c["missed"]
        heatmap.append(row)

    # Behavioural insights
    insights = []
    if most_missed_slot and most_consistent_slot and most_missed_slot != most_consistent_slot:
        insights.append(
            f"Your {most_missed_slot} medication adherence ({slot_stats[most_missed_slot]['adherence_percentage']}%) "
            f"is lower than your {most_consistent_slot} adherence ({slot_stats[most_consistent_slot]['adherence_percentage']}%)."
        )
    if trend_delta is not None:
        if trend_delta > 3:
            insights.append(f"Positive momentum: your recent 7-day adherence improved by +{trend_delta}%.")
        elif trend_delta < -3:
            insights.append(f"Attention needed: your recent 7-day adherence declined by {trend_delta}%.")
    if wkday_adh is not None and wkend_adh is not None:
        if wkend_adh + 10 < wkday_adh:
            insights.append(f"Weekend routines show lower consistency ({wkend_adh}% vs {wkday_adh}% on weekdays).")
        elif wkday_adh + 10 < wkend_adh:
            insights.append(f"Weekday routines show lower consistency ({wkday_adh}% vs {wkend_adh}% on weekends).")
    if not insights:
        insights.append("Your adherence pattern is balanced across recorded time slots.")

    # Optional Scikit-learn prototype check when >= 20 resolved doses and both classes present
    ml_info = {
        "available": False,
        "reason": "Requires >= 20 resolved doses with both taken and missed examples.",
    }
    if total_eligible >= 20 and taken_count >= 3 and missed_count >= 3:
        try:
            slot_map = {"morning": 0, "afternoon": 1, "evening": 2, "night": 3}
            X = np.array(
                [
                    [
                        slot_map.get(d.time_slot, 0),
                        1 if d.local_date.weekday() >= 5 else 0,
                        d.local_date.weekday(),
                    ]
                    for d in eligible
                ]
            )
            y = np.array([1 if d.status == "MISSED" else 0 for d in eligible])
            clf = LogisticRegression(max_iter=200)
            clf.fit(X, y)
            next_slot_code = slot_map.get(most_missed_slot or "evening", 2)
            is_wkend = 1 if datetime.now(timezone.utc).weekday() >= 5 else 0
            prob_miss = float(clf.predict_proba([[next_slot_code, is_wkend, datetime.now(timezone.utc).weekday()]])[0][1])
            ml_info = {
                "available": True,
                "model": "LogisticRegression (Prototype, non-clinical)",
                "sample_size": total_eligible,
                "estimated_next_slot_miss_probability": round(prob_miss * 100, 1),
                "note": "Auxiliary statistical signal trained only on this patient's historical logs; rule-based score remains primary.",
            }
        except Exception:
            pass

    if persist:
        db.add(
            RiskPrediction(
                patient_id=patient_id,
                risk_score=risk_score,
                risk_category=risk_category,
                engine_type="explainable_rule_v1",
                contributing_factors=factors,
                explanation=" ".join(explanations),
                suggested_action=suggested_action,
                disclaimer=PROTOTYPE_DISCLAIMER,
                metrics_snapshot={
                    "total_eligible": total_eligible,
                    "missed_count": missed_count,
                    "recent_adh": recent_adh,
                    "most_missed_slot": most_missed_slot,
                },
            )
        )
        db.commit()

    return {
        "patient_id": patient_id,
        "has_sufficient_data": True,
        "risk_score": risk_score,
        "risk_category": risk_category,
        "engine_type": "explainable_rule_v1",
        "contributing_factors": factors,
        "explanation": " ".join(explanations),
        "suggested_action": suggested_action,
        "disclaimer": PROTOTYPE_DISCLAIMER,
        "behaviour_profile": {
            "most_missed_slot": most_missed_slot,
            "most_consistent_slot": most_consistent_slot,
            "weekday_adherence": wkday_adh,
            "weekend_adherence": wkend_adh,
            "recent_trend_delta": trend_delta,
            "consecutive_misses": trailing_misses,
            "slot_stats": list(slot_stats.values()),
            "slot_heatmap": heatmap,
            "insights": insights,
        },
        "optional_ml_prototype": ml_info,
    }
