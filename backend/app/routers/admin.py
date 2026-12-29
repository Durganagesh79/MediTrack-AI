from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.database.session import get_db
from app.models.models import (
    Alert,
    DoseLog,
    Medication,
    MedicationSafetyEntry,
    Notification,
    Prescription,
    Profile,
    SystemConfig,
    SystemLog,
)
from app.schemas.schemas import AdminUserStatusUpdate, SafetyEntryCreate, SystemConfigUpdate
from app.utils.security import get_current_user, require_roles

router = APIRouter(prefix="/api", tags=["Admin & Notifications"])


@router.get("/notifications")
def list_notifications(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )
    return {
        "notifications": [
            {
                "id": n.id,
                "category": n.category,
                "title": n.title,
                "message": n.message,
                "language": n.language,
                "is_read": n.is_read,
                "email_status": n.email_status,
                "created_at": n.created_at.isoformat(),
            }
            for n in rows
        ]
    }


@router.post("/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == current_user.id).first()
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    notif.is_read = True
    notif.read_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": notif.id, "is_read": True}


@router.get("/admin/stats")
def get_admin_stats(
    current_user: Profile = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False

    return {
        "users": {
            "total": db.query(Profile).count(),
            "patients": db.query(Profile).filter(Profile.role == "patient").count(),
            "caregivers": db.query(Profile).filter(Profile.role == "caregiver").count(),
            "admins": db.query(Profile).filter(Profile.role == "admin").count(),
        },
        "clinical_activity": {
            "medications": db.query(Medication).count(),
            "prescriptions": db.query(Prescription).count(),
            "dose_logs": db.query(DoseLog).count(),
            "active_alerts": db.query(Alert).filter(Alert.status == "active").count(),
            "verified_safety_entries": db.query(MedicationSafetyEntry).count(),
        },
        "system_health": {
            "database_connected": db_ok,
            "database_backend": "PostgreSQL / Supabase" if settings.is_supabase_db else "SQLite (Local Mode)",
            "auth_mode": settings.AUTH_MODE,
            "gemini_configured": settings.is_gemini_configured,
            "smtp_configured": settings.is_smtp_configured,
            "ocr_engine": "Tesseract OCR + pdfplumber",
        },
    }


@router.get("/admin/users")
def list_users(
    current_user: Profile = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    users = db.query(Profile).order_by(Profile.created_at.desc()).all()
    return {
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role,
                "preferred_language": u.preferred_language,
                "is_active": u.is_active,
                "is_demo": u.is_demo,
                "created_at": u.created_at.isoformat(),
            }
            for u in users
        ]
    }


@router.patch("/admin/users/{user_id}/status")
def update_user_status(
    user_id: str,
    payload: AdminUserStatusUpdate,
    current_user: Profile = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    if user_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot deactivate your own admin account.")
    user = db.query(Profile).filter(Profile.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    user.is_active = payload.is_active
    db.add(
        SystemLog(
            level="INFO",
            source="admin.user_status",
            message=f"Updated user {user.email} is_active={payload.is_active}",
            user_id=current_user.id,
        )
    )
    db.commit()
    return {"id": user.id, "is_active": user.is_active}


@router.get("/admin/configs")
def get_system_configs(
    current_user: Profile = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    rows = db.query(SystemConfig).all()
    return {
        "configs": [
            {"key": c.key, "value": c.value, "description": c.description, "updated_at": c.updated_at.isoformat()}
            for c in rows
        ]
    }


@router.put("/admin/configs/{key}")
def upsert_system_config(
    key: str,
    payload: SystemConfigUpdate,
    current_user: Profile = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    cfg = db.query(SystemConfig).filter(SystemConfig.key == key).first()
    if cfg:
        cfg.value = payload.value
        if payload.description is not None:
            cfg.description = payload.description
        cfg.updated_by = current_user.id
    else:
        cfg = SystemConfig(
            key=key,
            value=payload.value,
            description=payload.description,
            updated_by=current_user.id,
        )
        db.add(cfg)
    db.commit()
    return {"key": cfg.key, "value": cfg.value}


@router.get("/admin/safety-catalog")
def get_safety_catalog(
    current_user: Profile = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    rows = db.query(MedicationSafetyEntry).order_by(MedicationSafetyEntry.drug_name.asc()).all()
    return {
        "entries": [
            {
                "id": e.id,
                "drug_name": e.drug_name,
                "generic_name": e.generic_name,
                "active_ingredients": e.active_ingredients,
                "drug_class": e.drug_class,
                "interactions": e.interactions,
                "warnings": e.warnings,
                "source_name": e.source_name,
                "source_url": e.source_url,
            }
            for e in rows
        ]
    }


@router.post("/admin/safety-catalog", status_code=status.HTTP_201_CREATED)
def add_safety_entry(
    payload: SafetyEntryCreate,
    current_user: Profile = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    exists = db.query(MedicationSafetyEntry).filter(MedicationSafetyEntry.drug_name == payload.drug_name.strip()).first()
    if exists:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Drug safety entry already exists")

    entry = MedicationSafetyEntry(
        drug_name=payload.drug_name.strip(),
        generic_name=payload.generic_name.strip(),
        active_ingredients=[i.strip().lower() for i in payload.active_ingredients],
        drug_class=payload.drug_class.strip(),
        interactions=payload.interactions,
        warnings=payload.warnings.strip(),
        source_name=payload.source_name.strip(),
        source_url=payload.source_url,
        is_verified=True,
        updated_by=current_user.id,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"id": entry.id, "drug_name": entry.drug_name}


@router.delete("/admin/safety-catalog/{entry_id}")
def delete_safety_entry(
    entry_id: str,
    current_user: Profile = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    entry = db.query(MedicationSafetyEntry).filter(MedicationSafetyEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entry not found")
    db.delete(entry)
    db.commit()
    return {"message": "Safety catalog entry deleted"}


@router.get("/admin/logs")
def get_system_logs(
    current_user: Profile = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    rows = db.query(SystemLog).order_by(SystemLog.created_at.desc()).limit(100).all()
    return {
        "logs": [
            {
                "id": r.id,
                "level": r.level,
                "source": r.source,
                "message": r.message,
                "details": r.details,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }
