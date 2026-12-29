import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.database.session import Base


def utcnow():
    return datetime.now(timezone.utc)


def new_uuid():
    return str(uuid.uuid4())


class Profile(Base):
    __tablename__ = "profiles"

    id = Column(String(36), primary_key=True, default=new_uuid)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=True)
    full_name = Column(String(150), nullable=False)
    role = Column(String(20), nullable=False, default="patient", index=True)
    phone = Column(String(30), nullable=True)
    preferred_language = Column(String(5), nullable=False, default="en")
    timezone = Column(String(64), nullable=False, default="Asia/Kolkata")
    date_of_birth = Column(Date, nullable=True)
    emergency_contact_note = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    is_demo = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    medications = relationship("Medication", back_populates="patient", cascade="all, delete-orphan")
    prescriptions = relationship("Prescription", back_populates="patient", cascade="all, delete-orphan")


class Prescription(Base):
    __tablename__ = "prescriptions"
    __table_args__ = (
        UniqueConstraint("patient_id", "file_hash", name="uq_prescription_patient_hash"),
    )

    id = Column(String(36), primary_key=True, default=new_uuid)
    patient_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    file_name = Column(String(255), nullable=False)
    file_path = Column(String(500), nullable=False)
    file_mime_type = Column(String(100), nullable=False)
    file_size_bytes = Column(Integer, nullable=False)
    file_hash = Column(String(64), nullable=False)
    ocr_status = Column(String(20), nullable=False, default="pending")
    ocr_engine = Column(String(80), nullable=True)
    ocr_confidence = Column(Float, nullable=True)
    raw_extracted_text = Column(Text, nullable=True)
    extracted_items = Column(JSON, nullable=False, default=list)
    confirmed_items = Column(JSON, nullable=False, default=list)
    doctor_name = Column(String(150), nullable=True)
    prescribed_date = Column(Date, nullable=True)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    patient = relationship("Profile", back_populates="prescriptions")


class Medication(Base):
    __tablename__ = "medications"

    id = Column(String(36), primary_key=True, default=new_uuid)
    patient_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    prescription_id = Column(String(36), ForeignKey("prescriptions.id", ondelete="SET NULL"), nullable=True)
    name = Column(String(200), nullable=False)
    generic_name = Column(String(200), nullable=True)
    strength = Column(String(100), nullable=True)
    form = Column(String(50), nullable=False, default="tablet")
    dosage_instructions = Column(Text, nullable=False)
    units_per_dose = Column(Float, nullable=False, default=1.0)
    current_stock = Column(Float, nullable=False, default=0.0)
    initial_stock = Column(Float, nullable=False, default=0.0)
    refill_threshold = Column(Float, nullable=False, default=5.0)
    status = Column(String(20), nullable=False, default="active")
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    patient = relationship("Profile", back_populates="medications")
    schedules = relationship("MedicationSchedule", back_populates="medication", cascade="all, delete-orphan")


class MedicationSchedule(Base):
    __tablename__ = "medication_schedules"

    id = Column(String(36), primary_key=True, default=new_uuid)
    patient_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    medication_id = Column(String(36), ForeignKey("medications.id", ondelete="CASCADE"), nullable=False, index=True)
    frequency_type = Column(String(30), nullable=False, default="daily")
    scheduled_times = Column(JSON, nullable=False, default=lambda: ["08:00"])
    days_of_week = Column(JSON, nullable=True)
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=True)
    timezone = Column(String(64), nullable=False, default="Asia/Kolkata")
    grace_period_minutes = Column(Integer, nullable=False, default=60)
    escalation_threshold_minutes = Column(Integer, nullable=False, default=120)
    is_active = Column(Boolean, nullable=False, default=True)
    paused_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    medication = relationship("Medication", back_populates="schedules")


class DoseLog(Base):
    __tablename__ = "dose_logs"
    __table_args__ = (
        UniqueConstraint("schedule_id", "scheduled_at", name="uq_dose_schedule_time"),
    )

    id = Column(String(36), primary_key=True, default=new_uuid)
    patient_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    medication_id = Column(String(36), ForeignKey("medications.id", ondelete="CASCADE"), nullable=False, index=True)
    schedule_id = Column(String(36), ForeignKey("medication_schedules.id", ondelete="CASCADE"), nullable=False)
    scheduled_at = Column(DateTime(timezone=True), nullable=False, index=True)
    local_date = Column(Date, nullable=False, index=True)
    time_slot = Column(String(20), nullable=False)
    status = Column(String(20), nullable=False, default="PENDING", index=True)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)
    confirmed_via = Column(String(30), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class CaregiverLink(Base):
    __tablename__ = "caregiver_links"
    __table_args__ = (
        UniqueConstraint("patient_id", "caregiver_email", name="uq_patient_caregiver_email"),
    )

    id = Column(String(36), primary_key=True, default=new_uuid)
    patient_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    caregiver_id = Column(String(36), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True, index=True)
    caregiver_email = Column(String(255), nullable=False)
    relationship_label = Column(String(80), nullable=False, default="Family Caregiver")
    status = Column(String(20), nullable=False, default="pending")
    can_view_reports = Column(Boolean, nullable=False, default=True)
    receive_missed_alerts = Column(Boolean, nullable=False, default=True)
    receive_stock_alerts = Column(Boolean, nullable=False, default=True)
    escalation_delay_minutes = Column(Integer, nullable=False, default=120)
    invited_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    responded_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class Alert(Base):
    __tablename__ = "alerts"

    id = Column(String(36), primary_key=True, default=new_uuid)
    patient_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    caregiver_id = Column(String(36), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True, index=True)
    dose_log_id = Column(String(36), ForeignKey("dose_logs.id", ondelete="SET NULL"), nullable=True)
    medication_id = Column(String(36), ForeignKey("medications.id", ondelete="SET NULL"), nullable=True)
    alert_type = Column(String(40), nullable=False)
    severity = Column(String(20), nullable=False, default="warning")
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="active", index=True)
    acknowledged_by = Column(String(36), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    acknowledged_at = Column(DateTime(timezone=True), nullable=True)
    dedup_key = Column(String(200), unique=True, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class RiskPrediction(Base):
    __tablename__ = "risk_predictions"

    id = Column(String(36), primary_key=True, default=new_uuid)
    patient_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    risk_score = Column(Integer, nullable=False)
    risk_category = Column(String(20), nullable=False)
    engine_type = Column(String(50), nullable=False, default="explainable_rule_v1")
    contributing_factors = Column(JSON, nullable=False, default=list)
    explanation = Column(Text, nullable=False)
    suggested_action = Column(Text, nullable=False)
    disclaimer = Column(Text, nullable=False)
    metrics_snapshot = Column(JSON, nullable=False, default=dict)
    computed_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class RefillRecord(Base):
    __tablename__ = "refill_records"

    id = Column(String(36), primary_key=True, default=new_uuid)
    patient_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    medication_id = Column(String(36), ForeignKey("medications.id", ondelete="CASCADE"), nullable=False, index=True)
    change_type = Column(String(30), nullable=False)
    quantity_delta = Column(Float, nullable=False)
    stock_after = Column(Float, nullable=False)
    dose_log_id = Column(String(36), ForeignKey("dose_logs.id", ondelete="SET NULL"), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    patient_id = Column(String(36), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=True)
    channel = Column(String(20), nullable=False, default="in_app")
    category = Column(String(30), nullable=False)
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    language = Column(String(5), nullable=False, default="en")
    is_read = Column(Boolean, nullable=False, default=False)
    read_at = Column(DateTime(timezone=True), nullable=True)
    email_status = Column(String(30), nullable=False, default="not_applicable")
    dedup_key = Column(String(200), unique=True, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class MedicationSafetyEntry(Base):
    __tablename__ = "medication_safety_entries"

    id = Column(String(36), primary_key=True, default=new_uuid)
    drug_name = Column(String(150), unique=True, nullable=False)
    generic_name = Column(String(150), nullable=False)
    active_ingredients = Column(JSON, nullable=False, default=list)
    drug_class = Column(String(120), nullable=False)
    interactions = Column(JSON, nullable=False, default=list)
    warnings = Column(Text, nullable=False)
    source_name = Column(String(200), nullable=False)
    source_url = Column(String(400), nullable=True)
    is_verified = Column(Boolean, nullable=False, default=True)
    updated_by = Column(String(36), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class SystemConfig(Base):
    __tablename__ = "system_configs"

    key = Column(String(100), primary_key=True)
    value = Column(JSON, nullable=False)
    description = Column(Text, nullable=True)
    updated_by = Column(String(36), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class SystemLog(Base):
    __tablename__ = "system_logs"

    id = Column(String(36), primary_key=True, default=new_uuid)
    level = Column(String(20), nullable=False, default="INFO")
    source = Column(String(80), nullable=False)
    message = Column(Text, nullable=False)
    details = Column(JSON, nullable=False, default=dict)
    user_id = Column(String(36), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
