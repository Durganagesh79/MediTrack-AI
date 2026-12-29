from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import uuid
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.ai.ocr_engine import compute_sha256, extract_text_from_file, parse_prescription_text
from app.config import settings
from app.database.session import get_db
from app.models.models import Medication, MedicationSchedule, Prescription, Profile, RefillRecord
from app.schemas.schemas import PrescriptionConfirmRequest
from app.services.scheduling import ensure_dose_logs_for_range
from app.utils.security import get_current_user, verify_patient_write_access

router = APIRouter(prefix="/api/prescriptions", tags=["Prescriptions & OCR"])

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".pdf"}


@router.get("")
def list_prescriptions(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_patient_write_access(current_user, current_user.id)
    rows = (
        db.query(Prescription)
        .filter(Prescription.patient_id == current_user.id)
        .order_by(Prescription.created_at.desc())
        .all()
    )
    return {
        "prescriptions": [
            {
                "id": p.id,
                "file_name": p.file_name,
                "file_mime_type": p.file_mime_type,
                "file_size_bytes": p.file_size_bytes,
                "ocr_status": p.ocr_status,
                "ocr_engine": p.ocr_engine,
                "ocr_confidence": p.ocr_confidence,
                "raw_extracted_text": p.raw_extracted_text,
                "extracted_items": p.extracted_items,
                "confirmed_items": p.confirmed_items,
                "doctor_name": p.doctor_name,
                "prescribed_date": p.prescribed_date.isoformat() if p.prescribed_date else None,
                "confirmed_at": p.confirmed_at.isoformat() if p.confirmed_at else None,
                "created_at": p.created_at.isoformat(),
            }
            for p in rows
        ]
    }


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_and_scan_prescription(
    file: UploadFile = File(...),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_patient_write_access(current_user, current_user.id)

    filename = Path(file.filename or "prescription").name
    ext = Path(filename).suffix.lower()
    content_type = (file.content_type or "").lower()

    if ext not in ALLOWED_EXTENSIONS or (content_type and content_type not in settings.ALLOWED_MIME_TYPES):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Only JPG, JPEG, PNG, and PDF files are accepted.",
        )

    raw_bytes = await file.read()
    size = len(raw_bytes)
    if size == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if size > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File exceeds maximum allowed size of 10 MB.",
        )

    file_hash = compute_sha256(raw_bytes)
    dup = (
        db.query(Prescription)
        .filter(Prescription.patient_id == current_user.id, Prescription.file_hash == file_hash)
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate prescription upload detected (matches '{dup.file_name}' uploaded on {dup.created_at.date()}).",
        )

    patient_dir = settings.UPLOAD_DIR / current_user.id
    patient_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4()}{ext}"
    stored_path = patient_dir / stored_name
    stored_path.write_bytes(raw_bytes)

    mime = "application/pdf" if ext == ".pdf" else f"image/{'jpeg' if ext in ('.jpg', '.jpeg') else 'png'}"
    ocr_res = extract_text_from_file(stored_path, mime)
    raw_text = ocr_res.get("text", "")
    confidence = float(ocr_res.get("confidence", 0.0) or 0.0)
    parsed = parse_prescription_text(raw_text, confidence)

    ocr_status = "processed" if raw_text.strip() else "failed"

    presc = Prescription(
        patient_id=current_user.id,
        file_name=filename,
        file_path=str(stored_path),
        file_mime_type=mime,
        file_size_bytes=size,
        file_hash=file_hash,
        ocr_status=ocr_status,
        ocr_engine=ocr_res.get("engine"),
        ocr_confidence=confidence,
        raw_extracted_text=raw_text,
        extracted_items=parsed["items"],
        doctor_name=parsed.get("doctor_name"),
    )
    db.add(presc)
    db.commit()
    db.refresh(presc)

    return {
        "id": presc.id,
        "file_name": presc.file_name,
        "ocr_status": presc.ocr_status,
        "ocr_engine": presc.ocr_engine,
        "ocr_confidence": presc.ocr_confidence,
        "raw_extracted_text": presc.raw_extracted_text,
        "extracted_items": presc.extracted_items,
        "doctor_name": presc.doctor_name,
        "warnings": parsed["warnings"],
        "requires_patient_confirmation": True,
    }


@router.post("/{prescription_id}/confirm")
def confirm_prescription(
    prescription_id: str,
    payload: PrescriptionConfirmRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Patient confirms reviewed/edited extracted items before creating active medications & schedules."""
    presc = db.query(Prescription).filter(Prescription.id == prescription_id).first()
    if not presc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found")
    verify_patient_write_access(current_user, presc.patient_id)

    if presc.ocr_status == "confirmed":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This prescription has already been confirmed.")

    created_meds = []
    created_scheds = []
    today = date.today()

    for item in payload.items:
        instructions = (item.dosage_instructions or "").strip()
        if not instructions:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Please enter dosage instructions for '{item.name}' before confirming.",
            )

        med = Medication(
            patient_id=current_user.id,
            prescription_id=presc.id,
            name=item.name.strip(),
            strength=item.strength.strip() if item.strength else None,
            dosage_instructions=instructions,
            units_per_dose=item.units_per_dose,
            current_stock=item.initial_stock,
            initial_stock=item.initial_stock,
            refill_threshold=5.0,
            status="active",
        )
        db.add(med)
        db.flush()
        db.add(
            RefillRecord(
                patient_id=current_user.id,
                medication_id=med.id,
                change_type="initial",
                quantity_delta=item.initial_stock,
                stock_after=item.initial_stock,
                notes=f"Confirmed from prescription '{presc.file_name}'",
            )
        )
        created_meds.append({"id": med.id, "name": med.name, "strength": med.strength})

        if payload.create_schedules:
            freq = item.frequency or ("twice_daily" if len(item.scheduled_times) == 2 else "thrice_daily" if len(item.scheduled_times) >= 3 else "daily")
            if freq not in ("daily", "twice_daily", "thrice_daily", "weekly", "custom"):
                freq = "custom"
            end_d = today + timedelta(days=item.duration_days - 1) if item.duration_days else None
            sched = MedicationSchedule(
                patient_id=current_user.id,
                medication_id=med.id,
                frequency_type=freq,
                scheduled_times=item.scheduled_times or ["08:30"],
                start_date=today,
                end_date=end_d,
                timezone=current_user.timezone or "Asia/Kolkata",
            )
            db.add(sched)
            db.flush()
            created_scheds.append({"id": sched.id, "medication_id": med.id})

    presc.doctor_name = payload.doctor_name or presc.doctor_name
    presc.prescribed_date = payload.prescribed_date
    presc.confirmed_items = [i.model_dump() for i in payload.items]
    presc.ocr_status = "confirmed"
    presc.confirmed_at = datetime.now(timezone.utc)
    db.commit()

    if payload.create_schedules:
        ensure_dose_logs_for_range(db, current_user.id, today, today)

    return {
        "message": "Prescription confirmed and medications activated.",
        "prescription_id": presc.id,
        "created_medications": created_meds,
        "created_schedules": created_scheds,
    }
