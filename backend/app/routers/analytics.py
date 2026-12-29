from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.ai.assistant import answer_medication_question
from app.ai.predictive_engine import compute_behaviour_and_risk
from app.ai.safety_checker import run_medication_safety_check
from app.database.session import get_db
from app.models.models import CaregiverLink, Profile
from app.schemas.schemas import AssistantQuestionRequest
from app.services.adherence import calculate_patient_adherence
from app.services.pdf_report import generate_doctor_summary_pdf
from app.services.scheduling import process_missed_doses_and_escalations
from app.utils.security import get_current_user, verify_patient_read_access

router = APIRouter(prefix="/api/analytics", tags=["Analytics, AI & Reports"])


@router.get("/adherence")
def get_adherence_analytics(
    patient_id: Optional[str] = Query(None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = patient_id or current_user.id
    verify_patient_read_access(db, current_user, target_id)
    process_missed_doses_and_escalations(db, patient_id=target_id)
    return calculate_patient_adherence(db, target_id)


@router.get("/risk")
def get_predictive_risk(
    patient_id: Optional[str] = Query(None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = patient_id or current_user.id
    verify_patient_read_access(db, current_user, target_id)
    return compute_behaviour_and_risk(db, target_id, persist=True)


@router.get("/safety")
def get_medication_safety(
    patient_id: Optional[str] = Query(None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = patient_id or current_user.id
    verify_patient_read_access(db, current_user, target_id)
    return run_medication_safety_check(db, target_id)


@router.post("/assistant")
def ask_ai_assistant(
    payload: AssistantQuestionRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "patient":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The AI medication assistant is scoped to patient accounts.",
        )
    return answer_medication_question(db, current_user, payload.question, payload.language)


@router.get("/report/pdf")
def download_doctor_pdf_report(
    period: str = Query("weekly", pattern="^(weekly|monthly)$"),
    patient_id: Optional[str] = Query(None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_id = patient_id or current_user.id
    verify_patient_read_access(db, current_user, target_id)

    if current_user.role == "caregiver":
        link = (
            db.query(CaregiverLink)
            .filter(
                CaregiverLink.patient_id == target_id,
                CaregiverLink.caregiver_id == current_user.id,
                CaregiverLink.status == "accepted",
            )
            .first()
        )
        if not link or not link.can_view_reports:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Patient has not granted report-viewing permission to this caregiver.",
            )

    pdf_bytes = generate_doctor_summary_pdf(db, target_id, period=period)
    filename = f"meditrack_{period}_summary_{target_id[:8]}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
