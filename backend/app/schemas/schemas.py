from datetime import date, datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator


# --- Auth & Profile ---
class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=150)
    role: Literal["patient", "caregiver"] = "patient"
    phone: Optional[str] = Field(None, max_length=30)
    preferred_language: Literal["en", "te"] = "en"
    timezone: str = Field("Asia/Kolkata", max_length=64)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        v = v.strip().lower()
        if "@" not in v or "." not in v.split("@")[-1]:
            raise ValueError("Invalid email address")
        return v


class LoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    phone: Optional[str] = Field(None, max_length=30)
    preferred_language: Optional[Literal["en", "te"]] = None
    timezone: Optional[str] = Field(None, max_length=64)
    date_of_birth: Optional[date] = None
    emergency_contact_note: Optional[str] = Field(None, max_length=500)


class ProfileOut(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    phone: Optional[str] = None
    preferred_language: str
    timezone: str
    date_of_birth: Optional[date] = None
    emergency_contact_note: Optional[str] = None
    is_active: bool
    is_demo: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: ProfileOut


# --- Medications ---
class MedicationCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    generic_name: Optional[str] = Field(None, max_length=200)
    strength: Optional[str] = Field(None, max_length=100)
    form: str = Field("tablet", max_length=50)
    dosage_instructions: str = Field(..., min_length=2, max_length=1000)
    units_per_dose: float = Field(1.0, gt=0, le=100)
    current_stock: float = Field(30.0, ge=0, le=10000)
    initial_stock: Optional[float] = Field(None, ge=0, le=10000)
    refill_threshold: float = Field(5.0, ge=0, le=1000)
    notes: Optional[str] = Field(None, max_length=1000)
    prescription_id: Optional[str] = None


class MedicationUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    generic_name: Optional[str] = Field(None, max_length=200)
    strength: Optional[str] = Field(None, max_length=100)
    form: Optional[str] = Field(None, max_length=50)
    dosage_instructions: Optional[str] = Field(None, min_length=2, max_length=1000)
    units_per_dose: Optional[float] = Field(None, gt=0, le=100)
    refill_threshold: Optional[float] = Field(None, ge=0, le=1000)
    status: Optional[Literal["active", "paused", "discontinued"]] = None
    notes: Optional[str] = Field(None, max_length=1000)


class RefillRequest(BaseModel):
    quantity_added: float = Field(..., gt=0, le=10000)
    notes: Optional[str] = Field(None, max_length=500)


# --- Schedules ---
class ScheduleCreate(BaseModel):
    medication_id: str
    frequency_type: Literal["daily", "twice_daily", "thrice_daily", "weekly", "custom"] = "daily"
    scheduled_times: list[str] = Field(..., min_length=1, max_length=8)
    days_of_week: Optional[list[int]] = None
    start_date: date
    end_date: Optional[date] = None
    timezone: str = Field("Asia/Kolkata", max_length=64)
    grace_period_minutes: int = Field(60, ge=5, le=360)
    escalation_threshold_minutes: int = Field(120, ge=15, le=720)

    @field_validator("scheduled_times")
    @classmethod
    def validate_times(cls, times: list[str]) -> list[str]:
        cleaned = []
        for t in times:
            parts = t.strip().split(":")
            if len(parts) != 2:
                raise ValueError(f"Invalid time format '{t}', expected HH:MM")
            hh, mm = int(parts[0]), int(parts[1])
            if not (0 <= hh <= 23 and 0 <= mm <= 59):
                raise ValueError(f"Invalid time value '{t}'")
            cleaned.append(f"{hh:02d}:{mm:02d}")
        return sorted(set(cleaned))


class ScheduleUpdate(BaseModel):
    frequency_type: Optional[Literal["daily", "twice_daily", "thrice_daily", "weekly", "custom"]] = None
    scheduled_times: Optional[list[str]] = None
    days_of_week: Optional[list[int]] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    timezone: Optional[str] = None
    grace_period_minutes: Optional[int] = Field(None, ge=5, le=360)
    escalation_threshold_minutes: Optional[int] = Field(None, ge=15, le=720)
    is_active: Optional[bool] = None


# --- Doses ---
class DoseActionRequest(BaseModel):
    notes: Optional[str] = Field(None, max_length=500)
    confirmed_via: Literal["manual", "voice_en", "voice_te"] = "manual"


# --- Prescriptions ---
class ExtractedMedicineItem(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    strength: Optional[str] = Field(None, max_length=100)
    dosage_instructions: Optional[str] = Field(None, max_length=500)
    frequency: Optional[str] = Field(None, max_length=100)
    duration_days: Optional[int] = Field(None, ge=1, le=3650)
    scheduled_times: list[str] = Field(default_factory=lambda: ["08:00"])
    initial_stock: float = Field(30.0, ge=0, le=10000)
    units_per_dose: float = Field(1.0, gt=0, le=100)
    confidence: Optional[float] = None


class PrescriptionConfirmRequest(BaseModel):
    doctor_name: Optional[str] = Field(None, max_length=150)
    prescribed_date: Optional[date] = None
    items: list[ExtractedMedicineItem] = Field(..., min_length=1)
    create_schedules: bool = True


# --- Caregivers ---
class CaregiverInviteRequest(BaseModel):
    caregiver_email: str = Field(..., min_length=5, max_length=255)
    relationship_label: str = Field("Family Caregiver", max_length=80)
    can_view_reports: bool = True
    receive_missed_alerts: bool = True
    receive_stock_alerts: bool = True
    escalation_delay_minutes: int = Field(120, ge=15, le=720)

    @field_validator("caregiver_email")
    @classmethod
    def norm_email(cls, v: str) -> str:
        return v.strip().lower()


class CaregiverRespondRequest(BaseModel):
    action: Literal["accept", "reject"]


class CaregiverPreferencesUpdate(BaseModel):
    can_view_reports: Optional[bool] = None
    receive_missed_alerts: Optional[bool] = None
    receive_stock_alerts: Optional[bool] = None
    escalation_delay_minutes: Optional[int] = Field(None, ge=15, le=720)
    status: Optional[Literal["revoked"]] = None


# --- AI Assistant ---
class AssistantQuestionRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1000)
    language: Literal["en", "te"] = "en"


# --- Admin ---
class AdminUserStatusUpdate(BaseModel):
    is_active: bool


class SafetyEntryCreate(BaseModel):
    drug_name: str = Field(..., min_length=2, max_length=150)
    generic_name: str = Field(..., min_length=2, max_length=150)
    active_ingredients: list[str] = Field(..., min_length=1)
    drug_class: str = Field(..., min_length=2, max_length=120)
    interactions: list[dict[str, Any]] = Field(default_factory=list)
    warnings: str = Field(..., min_length=2, max_length=2000)
    source_name: str = Field(..., min_length=2, max_length=200)
    source_url: Optional[str] = Field(None, max_length=400)


class SystemConfigUpdate(BaseModel):
    value: Any
    description: Optional[str] = None
