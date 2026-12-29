from datetime import datetime, timezone
import json
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session

from app.config import settings
from app.models.models import DoseLog, Medication, Profile
from app.services.adherence import calculate_patient_adherence
from app.services.scheduling import ensure_dose_logs_for_range
from app.ai.predictive_engine import compute_behaviour_and_risk


UNSAFE_MEDICAL_KEYWORDS = (
    "diagnose",
    "diagnosis",
    "stop taking",
    "skip my",
    "double dose",
    "increase dose",
    "decrease dose",
    "change dose",
    "prescribe",
    "chest pain",
    "breathing trouble",
    "overdose",
    "replace medicine",
    "cure",
)


def answer_medication_question(db: Session, patient: Profile, question: str, language: str = "en") -> dict:
    q_low = question.lower().strip()

    # Safety guardrail against clinical advice / diagnosis / dosing changes
    if any(kw in q_low for kw in UNSAFE_MEDICAL_KEYWORDS):
        if language == "te":
            ans = (
                "నేను మందుల మోతాదును మార్చడం, రోగ నిర్ధారణ చేయడం లేదా చికిత్స సలహాలు ఇవ్వలేను. "
                "దయచేసి మీ వైద్యుడిని లేదా అర్హత కలిగిన ఆరోగ్య నిపుణుడిని సంప్రదించండి. అత్యవసర పరిస్థితిలో స్థానిక అత్యవసర సేవలను సంప్రదించండి."
            )
        else:
            ans = (
                "I cannot provide medical diagnoses, prescribe treatments, or recommend changing or stopping a medication dose. "
                "Please consult your physician or a qualified healthcare professional right away—or seek urgent medical care if you are experiencing acute symptoms."
            )
        return {
            "answer": ans,
            "mode": "safety_guardrail",
            "language": language,
            "grounded_summary": {},
        }

    # Gather verified patient records
    try:
        tz = ZoneInfo(patient.timezone or "Asia/Kolkata")
    except Exception:
        tz = ZoneInfo("Asia/Kolkata")
    today_local = datetime.now(tz).date()
    today_logs = ensure_dose_logs_for_range(db, patient.id, today_local, today_local)
    meds = db.query(Medication).filter(Medication.patient_id == patient.id).all()
    med_map = {m.id: m for m in meds}

    adherence = calculate_patient_adherence(db, patient.id)
    risk = compute_behaviour_and_risk(db, patient.id, persist=False)

    now_utc = datetime.now(timezone.utc)
    today_items = []
    upcoming_items = []
    confirmed_items = []
    for dl in today_logs:
        m = med_map.get(dl.medication_id)
        if not m:
            continue
        sched_utc = dl.scheduled_at if dl.scheduled_at.tzinfo else dl.scheduled_at.replace(tzinfo=timezone.utc)
        local_t = sched_utc.astimezone(tz).strftime("%I:%M %p")
        entry = {
            "medication": m.name,
            "strength": m.strength,
            "time_local": local_t,
            "status": dl.status,
            "slot": dl.time_slot,
        }
        today_items.append(entry)
        if dl.status == "TAKEN":
            confirmed_items.append(entry)
        if dl.status == "PENDING" and sched_utc >= now_utc:
            upcoming_items.append(entry)

    low_stock = [
        {"name": m.name, "current_stock": m.current_stock, "refill_threshold": m.refill_threshold}
        for m in meds
        if m.status == "active" and m.current_stock <= m.refill_threshold
    ]

    context_payload = {
        "patient_name": patient.full_name,
        "today_date": today_local.isoformat(),
        "today_doses": today_items,
        "confirmed_today": confirmed_items,
        "next_upcoming_doses": upcoming_items[:3],
        "weekly_adherence_pct": adherence["weekly"]["adherence_percentage"],
        "overall_adherence_pct": adherence["overall"]["adherence_percentage"],
        "low_stock_medications": low_stock,
        "risk_estimate": {
            "score": risk["risk_score"],
            "category": risk["risk_category"],
            "explanation": risk["explanation"],
        },
    }

    # Try Gemini API if configured
    if settings.is_gemini_configured:
        try:
            from google import genai

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            lang_label = "Telugu" if language == "te" else "English"
            prompt = (
                f"You are MediTrack AI's controlled medication schedule assistant. Respond strictly in {lang_label}.\n"
                "Rules:\n"
                "1. Answer ONLY using the verified JSON data below. Never invent medicines, dosages, or timestamps.\n"
                "2. Never diagnose, prescribe, or suggest altering medication doses.\n"
                "3. Keep answers clear, warm, and concise.\n\n"
                f"VERIFIED PATIENT DATA:\n{json.dumps(context_payload, indent=2)}\n\n"
                f"PATIENT QUESTION: {question}"
            )
            resp = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt,
            )
            if resp and getattr(resp, "text", None):
                return {
                    "answer": resp.text.strip(),
                    "mode": "gemini_grounded",
                    "language": language,
                    "grounded_summary": context_payload,
                }
        except Exception:
            pass

    # Honest, verified deterministic response engine grounded in real DB data
    if any(w in q_low for w in ("next", "upcoming", "when", "తర్వాత", "ఎప్పుడు")):
        if upcoming_items:
            nxt = upcoming_items[0]
            ans = (
                f"మీ తదుపరి మందు {nxt['medication']} ({nxt['strength'] or ''}) {nxt['time_local']} కు షెడ్యూల్ చేయబడింది."
                if language == "te"
                else f"Your next upcoming scheduled dose is {nxt['medication']} ({nxt['strength'] or 'as prescribed'}) at {nxt['time_local']} today."
            )
        else:
            ans = (
                "ఈ రోజుకు ఇంకా రాబోయే డోసులు ఏవీ లేవు."
                if language == "te"
                else "You have no remaining upcoming pending doses scheduled for today."
            )
    elif any(w in q_low for w in ("confirmed", "taken", "already", "తీసుకున్న", "పూర్తయిన")):
        if confirmed_items:
            names = ", ".join(f"{x['medication']} ({x['time_local']})" for x in confirmed_items)
            ans = (
                f"ఈ రోజు మీరు ధృవీకరించిన డోసులు: {names}."
                if language == "te"
                else f"Today you have confirmed {len(confirmed_items)} dose(s): {names}."
            )
        else:
            ans = (
                "ఈ రోజు ఇంకా ఏ డోసు తీసుకున్నట్లు నమోదు కాలేదు."
                if language == "te"
                else "You have not confirmed any doses as taken yet today."
            )
    elif any(w in q_low for w in ("adherence", "week", "score", "risk", "వారపు", "అనుసరణ")):
        wk = adherence["weekly"]["adherence_percentage"]
        wk_str = f"{wk}%" if wk is not None else "no eligible doses yet"
        ans = (
            f"ఈ వారం మీ మందుల అనుసరణ {wk_str}. అంచనా వేసిన రిస్క్ స్థాయి: {risk['risk_category']} ({risk['risk_score']}/100)."
            if language == "te"
            else f"Your weekly medication adherence is {wk_str} ({adherence['weekly']['taken_doses']} taken, {adherence['weekly']['missed_doses']} missed). "
            f"Your prototype missed-dose risk estimate is {risk['risk_category']} ({risk['risk_score']}/100): {risk['explanation']}"
        )
    elif any(w in q_low for w in ("stock", "refill", "low", "స్టాక్", "నిల్వ")):
        if low_stock:
            desc = ", ".join(f"{m['name']} ({m['current_stock']} left)" for m in low_stock)
            ans = (
                f"తక్కువ స్టాక్ ఉన్న మందులు: {desc}."
                if language == "te"
                else f"Low-stock alert: {desc}. Please confirm a refill once obtained."
            )
        else:
            ans = (
                "ప్రస్తుతం మీ మందుల నిల్వ సంతృప్తికరంగా ఉంది."
                if language == "te"
                else "All active medications currently have stock above their refill thresholds."
            )
    else:
        if today_items:
            summary = "; ".join(f"{x['medication']} at {x['time_local']} [{x['status']}]" for x in today_items)
            ans = (
                f"ఈ రోజు మీ షెడ్యూల్: {summary}."
                if language == "te"
                else f"Here is your recorded schedule for today ({today_local.isoformat()}): {summary}."
            )
        else:
            ans = (
                "ఈ రోజుకు షెడ్యూల్ చేసిన మందులు ఏవీ లేవు."
                if language == "te"
                else "You have no active medication doses scheduled for today."
            )

    return {
        "answer": ans,
        "mode": "verified_local_engine",
        "language": language,
        "grounded_summary": context_payload,
    }
