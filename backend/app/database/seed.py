from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session

from app.models.models import (
    Alert,
    CaregiverLink,
    DoseLog,
    Medication,
    MedicationSafetyEntry,
    MedicationSchedule,
    Notification,
    Profile,
    RefillRecord,
    SystemConfig,
    SystemLog,
)
from app.utils.security import hash_password


VERIFIED_SAFETY_CATALOG = [
    {
        "drug_name": "Metformin",
        "generic_name": "Metformin Hydrochloride",
        "active_ingredients": ["metformin"],
        "drug_class": "Biguanide (Antidiabetic)",
        "interactions": [
            {
                "with_ingredient": "iodinated contrast",
                "severity": "high",
                "description": "Increased risk of lactic acidosis around iodinated contrast imaging procedures; clinicians typically assess renal function.",
            },
            {
                "with_ingredient": "alcohol",
                "severity": "moderate",
                "description": "Excessive alcohol intake may potentiate metformin's effect on lactate metabolism and hypoglycemia risk.",
            },
        ],
        "warnings": "Take with meals as prescribed to reduce gastrointestinal upset. Monitor renal function periodically with your physician.",
        "source_name": "DailyMed / FDA Prescribing Information (Metformin HCl)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
    {
        "drug_name": "Glimepiride",
        "generic_name": "Glimepiride",
        "active_ingredients": ["glimepiride"],
        "drug_class": "Sulfonylurea (Antidiabetic)",
        "interactions": [
            {
                "with_ingredient": "metformin",
                "severity": "moderate",
                "description": "Combined glucose-lowering therapy increases hypoglycemia vigilance; monitor blood glucose as directed by your doctor.",
            },
            {
                "with_ingredient": "fluconazole",
                "severity": "moderate",
                "description": "CYP2C9 inhibition may increase glimepiride exposure and hypoglycemia risk.",
            },
        ],
        "warnings": "Carry a fast-acting carbohydrate source if instructed. Do not skip meals after taking sulfonylureas.",
        "source_name": "DailyMed / FDA Label Reference (Glimepiride)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
    {
        "drug_name": "Amlodipine",
        "generic_name": "Amlodipine Besylate",
        "active_ingredients": ["amlodipine"],
        "drug_class": "Calcium Channel Blocker (Antihypertensive)",
        "interactions": [
            {
                "with_ingredient": "simvastatin",
                "severity": "moderate",
                "description": "Amlodipine can increase systemic exposure to simvastatin; FDA labeling limits simvastatin dose when co-administered.",
            },
            {
                "with_ingredient": "telmisartan",
                "severity": "low",
                "description": "Commonly prescribed combination for blood pressure control; monitor for excessive hypotension or dizziness.",
            },
        ],
        "warnings": "Rise slowly from sitting or lying positions if lightheadedness occurs. Report ankle swelling to your clinician.",
        "source_name": "DailyMed / FDA Prescribing Information (Amlodipine)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
    {
        "drug_name": "Telmisartan",
        "generic_name": "Telmisartan",
        "active_ingredients": ["telmisartan"],
        "drug_class": "Angiotensin II Receptor Blocker (ARB)",
        "interactions": [
            {
                "with_ingredient": "ibuprofen",
                "severity": "moderate",
                "description": "NSAIDs may attenuate antihypertensive effect and increase risk of renal impairment, especially in volume-depleted patients.",
            },
            {
                "with_ingredient": "potassium",
                "severity": "moderate",
                "description": "Potassium supplements or potassium-sparing diuretics may increase hyperkalemia risk.",
            },
            {
                "with_ingredient": "lisinopril",
                "severity": "high",
                "description": "Dual renin-angiotensin system blockade increases risks of hypotension, hyperkalemia, and renal impairment.",
            },
        ],
        "warnings": "Avoid pregnancy during ARB therapy. Monitor blood pressure and serum potassium periodically as advised.",
        "source_name": "DailyMed / FDA Prescribing Information (Telmisartan)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
    {
        "drug_name": "Atorvastatin",
        "generic_name": "Atorvastatin Calcium",
        "active_ingredients": ["atorvastatin"],
        "drug_class": "HMG-CoA Reductase Inhibitor (Statin)",
        "interactions": [
            {
                "with_ingredient": "clarithromycin",
                "severity": "high",
                "description": "Strong CYP3A4 inhibitors significantly raise atorvastatin levels and myopathy risk.",
            },
            {
                "with_ingredient": "grapefruit",
                "severity": "moderate",
                "description": "Large quantities of grapefruit juice can increase atorvastatin plasma concentrations.",
            },
        ],
        "warnings": "Report unexplained muscle pain, tenderness, or weakness promptly to a physician.",
        "source_name": "DailyMed / FDA Prescribing Information (Atorvastatin)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
    {
        "drug_name": "Aspirin",
        "generic_name": "Acetylsalicylic Acid",
        "active_ingredients": ["aspirin"],
        "drug_class": "Antiplatelet / NSAID",
        "interactions": [
            {
                "with_ingredient": "ibuprofen",
                "severity": "moderate",
                "description": "Concurrent NSAIDs can increase GI bleeding risk and may interfere with cardioprotective low-dose aspirin antiplatelet effect.",
            },
            {
                "with_ingredient": "clopidogrel",
                "severity": "moderate",
                "description": "Dual antiplatelet therapy increases bleeding risk and requires close physician oversight.",
            },
            {
                "with_ingredient": "warfarin",
                "severity": "high",
                "description": "Substantially increases risk of major gastrointestinal and systemic bleeding.",
            },
        ],
        "warnings": "Seek prompt medical care for signs of unusual bleeding or black stools.",
        "source_name": "DailyMed / FDA Label Reference (Aspirin)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
    {
        "drug_name": "Ibuprofen",
        "generic_name": "Ibuprofen",
        "active_ingredients": ["ibuprofen"],
        "drug_class": "Nonsteroidal Anti-Inflammatory Drug (NSAID)",
        "interactions": [
            {
                "with_ingredient": "aspirin",
                "severity": "moderate",
                "description": "Additive gastrointestinal bleeding risk and potential attenuation of low-dose aspirin cardioprotection.",
            },
            {
                "with_ingredient": "telmisartan",
                "severity": "moderate",
                "description": "May reduce antihypertensive effect and impair renal function.",
            },
        ],
        "warnings": "Use the lowest effective duration only when prescribed or recommended; avoid duplicate NSAID products.",
        "source_name": "DailyMed / FDA Label Reference (Ibuprofen)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
    {
        "drug_name": "Paracetamol",
        "generic_name": "Acetaminophen",
        "active_ingredients": ["acetaminophen"],
        "drug_class": "Analgesic / Antipyretic",
        "interactions": [
            {
                "with_ingredient": "acetaminophen",
                "severity": "high",
                "description": "Duplicate acetaminophen/paracetamol across combination products increases risk of hepatotoxicity.",
            },
            {
                "with_ingredient": "warfarin",
                "severity": "moderate",
                "description": "High regular doses of acetaminophen may potentiate anticoagulant effect of warfarin.",
            },
        ],
        "warnings": "Check all combination cold/pain medicines for duplicate paracetamol/acetaminophen.",
        "source_name": "DailyMed / FDA Label Reference (Acetaminophen)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
    {
        "drug_name": "Losartan",
        "generic_name": "Losartan Potassium",
        "active_ingredients": ["losartan"],
        "drug_class": "Angiotensin II Receptor Blocker (ARB)",
        "interactions": [
            {
                "with_ingredient": "telmisartan",
                "severity": "high",
                "description": "Duplicate ARB therapy increases risk of hypotension, hyperkalemia, and kidney injury.",
            },
            {
                "with_ingredient": "ibuprofen",
                "severity": "moderate",
                "description": "NSAIDs may reduce blood-pressure-lowering efficacy and affect renal function.",
            },
        ],
        "warnings": "Do not combine multiple ARBs unless explicitly directed by a specialist.",
        "source_name": "DailyMed / FDA Label Reference (Losartan)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
    {
        "drug_name": "Clopidogrel",
        "generic_name": "Clopidogrel Bisulfate",
        "active_ingredients": ["clopidogrel"],
        "drug_class": "P2Y12 Platelet Inhibitor",
        "interactions": [
            {
                "with_ingredient": "omeprazole",
                "severity": "moderate",
                "description": "Omeprazole inhibits CYP2C19 conversion of clopidogrel to its active metabolite; pantoprazole is often discussed as an alternative.",
            },
            {
                "with_ingredient": "aspirin",
                "severity": "moderate",
                "description": "Increases bleeding risk when combined; physician supervision required.",
            },
        ],
        "warnings": "Never discontinue antiplatelet therapy after cardiac procedures without consulting your cardiologist.",
        "source_name": "DailyMed / FDA Label Reference (Clopidogrel)",
        "source_url": "https://dailymed.nlm.nih.gov/",
    },
]


DEFAULT_SYSTEM_CONFIGS = [
    ("default_grace_period_minutes", 60, "Minutes after scheduled time before an unresolved dose is marked MISSED"),
    ("default_escalation_threshold_minutes", 120, "Minutes after scheduled time before notifying authorised caregivers"),
    ("default_refill_threshold", 5, "Default tablet/unit count triggering low-stock warnings"),
    ("predictive_thresholds", {"low_max": 29, "moderate_max": 59, "high_min": 60}, "Prototype rule-based risk score cutoffs"),
]


def seed_database(db: Session) -> None:
    """Seeds verified drug safety catalog, system configs, and isolated synthetic demo accounts."""
    for item in VERIFIED_SAFETY_CATALOG:
        exists = db.query(MedicationSafetyEntry).filter(MedicationSafetyEntry.drug_name == item["drug_name"]).first()
        if not exists:
            db.add(MedicationSafetyEntry(**item, is_verified=True))

    for key, value, desc in DEFAULT_SYSTEM_CONFIGS:
        exists = db.query(SystemConfig).filter(SystemConfig.key == key).first()
        if not exists:
            db.add(SystemConfig(key=key, value=value, description=desc))

    # Seed Admin + Clearly Labeled Synthetic Demo Patient & Caregiver Showcase
    admin = db.query(Profile).filter(Profile.email == "admin@meditrack.ai").first()
    if not admin:
        admin = Profile(
            email="admin@meditrack.ai",
            password_hash=hash_password("Admin@123"),
            full_name="Dr. Kavitha Rao (Platform Admin)",
            role="admin",
            phone="+91-9000000001",
            preferred_language="en",
            timezone="Asia/Kolkata",
            is_demo=True,
        )
        db.add(admin)

    demo_patient = db.query(Profile).filter(Profile.email == "patient.demo@meditrack.ai").first()
    demo_caregiver = db.query(Profile).filter(Profile.email == "caregiver.demo@meditrack.ai").first()

    if not demo_caregiver:
        demo_caregiver = Profile(
            email="caregiver.demo@meditrack.ai",
            password_hash=hash_password("DemoCare@123"),
            full_name="Anitha Devi (Demo Caregiver)",
            role="caregiver",
            phone="+91-9848011223",
            preferred_language="te",
            timezone="Asia/Kolkata",
            is_demo=True,
        )
        db.add(demo_caregiver)

    if not demo_patient:
        demo_patient = Profile(
            email="patient.demo@meditrack.ai",
            password_hash=hash_password("DemoPass@123"),
            full_name="Ramesh Kumar (Synthetic Demo)",
            role="patient",
            phone="+91-9848099887",
            preferred_language="en",
            timezone="Asia/Kolkata",
            date_of_birth=date(1964, 5, 14),
            emergency_contact_note="Daughter: Anitha Devi (+91-9848011223)",
            is_demo=True,
        )
        db.add(demo_patient)
        db.flush()
        db.flush()

        # Caregiver consent link (accepted)
        db.add(
            CaregiverLink(
                patient_id=demo_patient.id,
                caregiver_id=demo_caregiver.id,
                caregiver_email=demo_caregiver.email,
                relationship_label="Daughter (Primary Caregiver)",
                status="accepted",
                can_view_reports=True,
                receive_missed_alerts=True,
                receive_stock_alerts=True,
                escalation_delay_minutes=120,
                responded_at=datetime.now(timezone.utc),
            )
        )

        # Realistic synthetic chronic-care regimen
        med1 = Medication(
            patient_id=demo_patient.id,
            name="Metformin",
            generic_name="Metformin Hydrochloride",
            strength="500 mg",
            form="tablet",
            dosage_instructions="Take 1 tablet after breakfast and 1 tablet after dinner",
            units_per_dose=1.0,
            current_stock=24.0,
            initial_stock=30.0,
            refill_threshold=6.0,
            status="active",
            notes="Type 2 Diabetes maintenance",
        )
        med2 = Medication(
            patient_id=demo_patient.id,
            name="Amlodipine",
            generic_name="Amlodipine Besylate",
            strength="5 mg",
            form="tablet",
            dosage_instructions="Take 1 tablet every morning after breakfast",
            units_per_dose=1.0,
            current_stock=4.0,
            initial_stock=30.0,
            refill_threshold=5.0,
            status="active",
            notes="Hypertension control (Low stock example)",
        )
        med3 = Medication(
            patient_id=demo_patient.id,
            name="Atorvastatin",
            generic_name="Atorvastatin Calcium",
            strength="10 mg",
            form="tablet",
            dosage_instructions="Take 1 tablet at bedtime",
            units_per_dose=1.0,
            current_stock=18.0,
            initial_stock=30.0,
            refill_threshold=5.0,
            status="active",
            notes="Lipid management",
        )
        db.add_all([med1, med2, med3])
        db.flush()

        for m in (med1, med2, med3):
            db.add(
                RefillRecord(
                    patient_id=demo_patient.id,
                    medication_id=m.id,
                    change_type="initial",
                    quantity_delta=m.initial_stock,
                    stock_after=m.initial_stock,
                    notes="Initial synthetic demo inventory",
                )
            )

        tz = ZoneInfo("Asia/Kolkata")
        today_local = datetime.now(tz).date()
        start_d = today_local - timedelta(days=10)

        sched1 = MedicationSchedule(
            patient_id=demo_patient.id,
            medication_id=med1.id,
            frequency_type="twice_daily",
            scheduled_times=["08:30", "20:30"],
            start_date=start_d,
            timezone="Asia/Kolkata",
            grace_period_minutes=60,
            escalation_threshold_minutes=120,
        )
        sched2 = MedicationSchedule(
            patient_id=demo_patient.id,
            medication_id=med2.id,
            frequency_type="daily",
            scheduled_times=["08:30"],
            start_date=start_d,
            timezone="Asia/Kolkata",
            grace_period_minutes=60,
            escalation_threshold_minutes=120,
        )
        sched3 = MedicationSchedule(
            patient_id=demo_patient.id,
            medication_id=med3.id,
            frequency_type="daily",
            scheduled_times=["21:30"],
            start_date=start_d,
            timezone="Asia/Kolkata",
            grace_period_minutes=60,
            escalation_threshold_minutes=120,
        )
        db.add_all([sched1, sched2, sched3])
        db.flush()

        # Generate past 10 days of realistic dose history (with evening misses so predictive AI shows real patterns!)
        now_utc = datetime.now(timezone.utc)
        last_missed_dose = None
        for day_offset in range(10, 0, -1):
            d = today_local - timedelta(days=day_offset)
            for sched, med, times in [
                (sched1, med1, ["08:30", "20:30"]),
                (sched2, med2, ["08:30"]),
                (sched3, med3, ["21:30"]),
            ]:
                for t_str in times:
                    hh, mm = map(int, t_str.split(":"))
                    dt_local = datetime(d.year, d.month, d.day, hh, mm, tzinfo=tz)
                    dt_utc = dt_local.astimezone(timezone.utc)
                    slot = "morning" if hh < 12 else ("afternoon" if hh < 17 else ("evening" if hh < 21 else "night"))

                    # Pattern: morning nearly 100%, evening/night has realistic misses on recent days
                    if slot in ("evening", "night") and day_offset in (1, 2, 4, 7):
                        status_val = "MISSED"
                        conf_at = None
                        conf_via = "auto_missed"
                    elif slot == "morning" and day_offset == 6 and med.id == med2.id:
                        status_val = "SKIPPED"
                        conf_at = dt_utc + timedelta(minutes=15)
                        conf_via = "manual"
                    else:
                        status_val = "TAKEN"
                        conf_at = dt_utc + timedelta(minutes=12)
                        conf_via = "manual"

                    dl = DoseLog(
                        patient_id=demo_patient.id,
                        medication_id=med.id,
                        schedule_id=sched.id,
                        scheduled_at=dt_utc,
                        local_date=d,
                        time_slot=slot,
                        status=status_val,
                        confirmed_at=conf_at,
                        confirmed_via=conf_via,
                        notes="Delayed due to evening travel" if status_val == "MISSED" else None,
                    )
                    db.add(dl)
                    if status_val == "MISSED":
                        last_missed_dose = dl

        db.flush()

        # Escalation alert & low-stock alert for demo caregiver
        if last_missed_dose:
            db.add(
                Alert(
                    patient_id=demo_patient.id,
                    caregiver_id=demo_caregiver.id,
                    dose_log_id=last_missed_dose.id,
                    medication_id=last_missed_dose.medication_id,
                    alert_type="missed_dose_escalation",
                    severity="high",
                    title="Evening Dose Missed (Demo Escalation)",
                    message="Ramesh Kumar (Synthetic Demo) has an unconfirmed evening/night dose past the 120-minute escalation threshold.",
                    status="active",
                    dedup_key=f"demo_esc_{last_missed_dose.id}",
                )
            )

        db.add(
            Alert(
                patient_id=demo_patient.id,
                caregiver_id=demo_caregiver.id,
                medication_id=med2.id,
                alert_type="low_stock",
                severity="warning",
                title="Low Stock Warning: Amlodipine 5 mg",
                message="Only 4 tablets remaining (refill threshold: 5). Refill recommended soon.",
                status="active",
                dedup_key=f"demo_stock_{med2.id}",
            )
        )

        db.add(
            Notification(
                user_id=demo_caregiver.id,
                patient_id=demo_patient.id,
                channel="in_app",
                category="escalation",
                title="Caregiver Alert: Unconfirmed Evening Dose",
                message="Ramesh Kumar (Synthetic Demo) missed a scheduled evening dose. Please check in gently.",
                language="te",
                dedup_key=f"demo_notif_{demo_patient.id}_esc",
            )
        )

        db.add(
            SystemLog(
                level="INFO",
                source="seed",
                message="Initialized MediTrack AI verified drug catalog and isolated synthetic demo showcase.",
                details={"demo_patient_id": demo_patient.id},
            )
        )

    db.commit()
