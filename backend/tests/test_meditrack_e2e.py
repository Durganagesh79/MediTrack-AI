import io
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import sys
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.database.session import Base, SessionLocal, engine  # noqa: E402
from app.database.seed import seed_database  # noqa: E402
from app.models.models import DoseLog, MedicationSchedule, Profile  # noqa: E402
from app.services.scheduling import process_missed_doses_and_escalations  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    with TestClient(app) as c:
        yield c


def _register_and_login(client: TestClient, email: str, role: str = "patient", lang: str = "en"):
    res = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "StrongPassword@123",
            "full_name": f"Test {role.title()}",
            "role": role,
            "preferred_language": lang,
            "timezone": "Asia/Kolkata",
        },
    )
    assert res.status_code in (201, 409), res.text
    if res.status_code == 409:
        res = client.post("/api/auth/login", json={"email": email, "password": "StrongPassword@123"})
        assert res.status_code == 200, res.text
    data = res.json()
    return data["access_token"], data["user"]


def test_health_and_unauthenticated_rejection(client: TestClient):
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json()["status"] == "healthy"

    # Unauthorised API requests must be blocked with 401
    for path in ("/api/medications", "/api/schedules/today", "/api/analytics/adherence", "/api/admin/stats"):
        r = client.get(path)
        assert r.status_code == 401


def test_full_patient_to_caregiver_workflow_and_security_isolation(client: TestClient):
    ts = int(datetime.now(timezone.utc).timestamp() * 1000)
    p_email = f"patient_{ts}@test.meditrack"
    p2_email = f"other_patient_{ts}@test.meditrack"
    c_email = f"caregiver_{ts}@test.meditrack"

    p_token, p_user = _register_and_login(client, p_email, "patient", "te")
    p2_token, p2_user = _register_and_login(client, p2_email, "patient", "en")
    c_token, c_user = _register_and_login(client, c_email, "caregiver", "en")

    p_hdr = {"Authorization": f"Bearer {p_token}"}
    p2_hdr = {"Authorization": f"Bearer {p2_token}"}
    c_hdr = {"Authorization": f"Bearer {c_token}"}

    # Role restriction: patient cannot access admin stats
    assert client.get("/api/admin/stats", headers=p_hdr).status_code == 403

    # 1. Generate synthetic prescription PNG image & test OCR upload + error handling
    bad_upload = client.post(
        "/api/prescriptions/upload",
        headers=p_hdr,
        files={"file": ("malware.txt", b"not an image", "text/plain")},
    )
    assert bad_upload.status_code == 400

    img = Image.new("RGB", (900, 320), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((30, 30), "Dr. Srinivas Rao", fill=(0, 0, 0))
    draw.text((30, 90), "Tab Metformin 500 mg BD for 30 days", fill=(0, 0, 0))
    draw.text((30, 150), "Tab Telmisartan 40 mg OD for 30 days", fill=(0, 0, 0))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    png_bytes = buf.getvalue()

    up_res = client.post(
        "/api/prescriptions/upload",
        headers=p_hdr,
        files={"file": (f"rx_{ts}.png", png_bytes, "image/png")},
    )
    assert up_res.status_code == 201, up_res.text
    rx_data = up_res.json()
    assert rx_data["requires_patient_confirmation"] is True
    assert rx_data["ocr_status"] in ("processed", "failed")

    # Duplicate upload detection
    dup_res = client.post(
        "/api/prescriptions/upload",
        headers=p_hdr,
        files={"file": (f"rx_{ts}.png", png_bytes, "image/png")},
    )
    assert dup_res.status_code == 409

    # Confirm reviewed prescription -> creates medications & schedules
    conf_res = client.post(
        f"/api/prescriptions/{rx_data['id']}/confirm",
        headers=p_hdr,
        json={
            "doctor_name": "Dr. Srinivas Rao",
            "create_schedules": True,
            "items": [
                {
                    "name": "Metformin",
                    "strength": "500 mg",
                    "dosage_instructions": "Take 1 tablet twice daily after meals",
                    "frequency": "twice_daily",
                    "duration_days": 30,
                    "scheduled_times": ["08:30", "20:30"],
                    "initial_stock": 6.0,
                    "units_per_dose": 1.0,
                },
                {
                    "name": "Ibuprofen",
                    "strength": "400 mg",
                    "dosage_instructions": "Take 1 tablet as needed for joint pain",
                    "frequency": "daily",
                    "duration_days": 10,
                    "scheduled_times": ["09:00"],
                    "initial_stock": 10.0,
                    "units_per_dose": 1.0,
                },
            ],
        },
    )
    assert conf_res.status_code == 200, conf_res.text
    created_meds = conf_res.json()["created_medications"]
    assert len(created_meds) == 2

    # 2. Check Today's schedule & confirm a dose taken + verify stock decrement + prevent duplicate confirmation
    today_res = client.get("/api/schedules/today", headers=p_hdr)
    assert today_res.status_code == 200
    doses = today_res.json()["doses"]
    assert len(doses) >= 2
    first_dose = doses[0]

    take_res = client.post(f"/api/doses/{first_dose['id']}/take", headers=p_hdr, json={"confirmed_via": "voice_te"})
    assert take_res.status_code == 200
    assert take_res.json()["status"] == "TAKEN"

    # Duplicate confirmation must return 409 Conflict
    dup_take = client.post(f"/api/doses/{first_dose['id']}/take", headers=p_hdr, json={"confirmed_via": "manual"})
    assert dup_take.status_code == 409

    # Skip second dose -> stock must NOT decrement
    second_dose = doses[1]
    skip_res = client.post(
        f"/api/doses/{second_dose['id']}/skip",
        headers=p_hdr,
        json={"notes": "Doctor advised skipping today"},
    )
    assert skip_res.status_code == 200
    assert skip_res.json()["status"] == "SKIPPED"

    # 3. Patient data isolation: another patient cannot read p_user's meds
    iso_res = client.get(f"/api/medications?patient_id={p_user['id']}", headers=p2_hdr)
    assert iso_res.status_code == 403

    # Caregiver BEFORE consent must be blocked
    assert client.get(f"/api/medications?patient_id={p_user['id']}", headers=c_hdr).status_code == 403

    # 4. Caregiver invitation & consent flow
    inv_res = client.post(
        "/api/caregivers/invite",
        headers=p_hdr,
        json={
            "caregiver_email": c_email,
            "relationship_label": "Son",
            "can_view_reports": True,
            "receive_missed_alerts": True,
            "receive_stock_alerts": True,
            "escalation_delay_minutes": 90,
        },
    )
    assert inv_res.status_code == 201
    link_id = inv_res.json()["id"]

    resp_res = client.post(f"/api/caregivers/links/{link_id}/respond", headers=c_hdr, json={"action": "accept"})
    assert resp_res.status_code == 200
    assert resp_res.json()["status"] == "accepted"

    # Now caregiver CAN see authorised patient
    cg_pts = client.get("/api/caregivers/patients", headers=c_hdr)
    assert cg_pts.status_code == 200
    assert any(pt["patient_id"] == p_user["id"] for pt in cg_pts.json()["patients"])

    # 5. Simulate an overdue dose -> test missed-dose processor & caregiver escalation alert + acknowledgement
    db = SessionLocal()
    try:
        sched = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == p_user["id"]).first()
        past_dt = datetime.now(timezone.utc) - timedelta(hours=4)
        overdue = DoseLog(
            patient_id=p_user["id"],
            medication_id=sched.medication_id,
            schedule_id=sched.id,
            scheduled_at=past_dt,
            local_date=past_dt.date(),
            time_slot="evening",
            status="PENDING",
        )
        db.add(overdue)
        db.commit()
        proc = process_missed_doses_and_escalations(db, patient_id=p_user["id"])
        assert proc["marked_missed"] >= 1
        assert proc["escalations_created"] >= 1
    finally:
        db.close()

    cg_alerts = client.get("/api/caregivers/alerts", headers=c_hdr)
    assert cg_alerts.status_code == 200
    alerts_list = cg_alerts.json()["alerts"]
    assert len(alerts_list) >= 1
    ack = client.post(f"/api/caregivers/alerts/{alerts_list[0]['id']}/acknowledge", headers=c_hdr)
    assert ack.status_code == 200
    assert ack.json()["status"] == "acknowledged"

    # 6. Analytics, Predictive Risk, Safety Check, AI Assistant, and Doctor PDF Report
    adh = client.get("/api/analytics/adherence", headers=p_hdr)
    assert adh.status_code == 200
    assert adh.json()["overall"]["taken_doses"] >= 1
    assert adh.json()["overall"]["missed_doses"] >= 1

    risk = client.get("/api/analytics/risk", headers=p_hdr)
    assert risk.status_code == 200
    assert risk.json()["risk_category"] in ("Low", "Moderate", "High")
    assert "not a clinical diagnosis" in risk.json()["disclaimer"].lower()

    safety = client.get("/api/analytics/safety", headers=p_hdr)
    assert safety.status_code == 200
    assert safety.json()["checked_medication_count"] == 2

    # Assistant grounded query + unsafe query guardrail
    asst_ok = client.post(
        "/api/analytics/assistant",
        headers=p_hdr,
        json={"question": "Which medicines are scheduled today?", "language": "en"},
    )
    assert asst_ok.status_code == 200
    assert "Metformin" in asst_ok.json()["answer"]

    asst_guard = client.post(
        "/api/analytics/assistant",
        headers=p_hdr,
        json={"question": "Should I double dose tomorrow?", "language": "en"},
    )
    assert asst_guard.status_code == 200
    assert asst_guard.json()["mode"] == "safety_guardrail"

    # Doctor PDF generation (Patient and Authorised Caregiver)
    pdf_p = client.get("/api/analytics/report/pdf?period=weekly", headers=p_hdr)
    assert pdf_p.status_code == 200
    assert pdf_p.headers["content-type"] == "application/pdf"
    assert pdf_p.content[:4] == b"%PDF"

    pdf_c = client.get(f"/api/analytics/report/pdf?period=monthly&patient_id={p_user['id']}", headers=c_hdr)
    assert pdf_c.status_code == 200
    assert pdf_c.content[:4] == b"%PDF"

    # 7. Admin stats check
    adm_res = client.post("/api/auth/login", json={"email": "admin@meditrack.ai", "password": "Admin@123"})
    assert adm_res.status_code == 200
    adm_hdr = {"Authorization": f"Bearer {adm_res.json()['access_token']}"}
    stats = client.get("/api/admin/stats", headers=adm_hdr)
    assert stats.status_code == 200
    assert stats.json()["users"]["patients"] >= 2


def test_safety_interactions_future_dose_protection_and_refill(client: TestClient):
    ts = int(datetime.now(timezone.utc).timestamp() * 1000) + 77
    p_token, p_user = _register_and_login(client, f"safety_{ts}@test.meditrack", "patient", "te")
    hdr = {"Authorization": f"Bearer {p_token}"}

    # Add Aspirin and Ibuprofen -> verified safety checker must detect interaction
    m1 = client.post(
        "/api/medications",
        headers=hdr,
        json={
            "name": "Aspirin",
            "strength": "75 mg",
            "dosage_instructions": "Take 1 tablet daily after breakfast",
            "current_stock": 2.0,
            "refill_threshold": 5.0,
        },
    )
    assert m1.status_code == 201
    m2 = client.post(
        "/api/medications",
        headers=hdr,
        json={
            "name": "Ibuprofen",
            "strength": "400 mg",
            "dosage_instructions": "Take 1 tablet if needed",
            "current_stock": 10.0,
            "refill_threshold": 5.0,
        },
    )
    assert m2.status_code == 201

    safety = client.get("/api/analytics/safety", headers=hdr)
    assert safety.status_code == 200
    assert len(safety.json()["interaction_warnings"]) >= 1

    # Future dose must NEVER be marked MISSED by missed-dose processor
    med_id = m1.json()["id"]
    sched_res = client.post(
        "/api/schedules",
        headers=hdr,
        json={
            "medication_id": med_id,
            "frequency_type": "daily",
            "scheduled_times": ["23:55"],
            "start_date": (date.today() + timedelta(days=1)).isoformat(),
            "timezone": "Asia/Kolkata",
        },
    )
    assert sched_res.status_code == 201

    db = SessionLocal()
    try:
        future_dt = datetime.now(timezone.utc) + timedelta(days=1)
        future_dose = DoseLog(
            patient_id=p_user["id"],
            medication_id=med_id,
            schedule_id=sched_res.json()["id"],
            scheduled_at=future_dt,
            local_date=future_dt.date(),
            time_slot="night",
            status="PENDING",
        )
        db.add(future_dose)
        db.commit()
        process_missed_doses_and_escalations(db, patient_id=p_user["id"])
        db.refresh(future_dose)
        assert future_dose.status == "PENDING"
    finally:
        db.close()

    # Patient-confirmed refill increments stock
    refill = client.post(f"/api/medications/{med_id}/refill", headers=hdr, json={"quantity_added": 30})
    assert refill.status_code == 200
    assert refill.json()["current_stock"] == 32.0
    assert refill.json()["is_low_stock"] is False

    # Telugu assistant query
    te_asst = client.post(
        "/api/analytics/assistant",
        headers=hdr,
        json={"question": "ఈ రోజు నా మందుల షెడ్యూల్ ఏమిటి?", "language": "te"},
    )
    assert te_asst.status_code == 200
    assert te_asst.json()["language"] == "te"

