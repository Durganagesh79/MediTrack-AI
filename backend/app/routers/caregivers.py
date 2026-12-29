from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.ai.predictive_engine import compute_behaviour_and_risk
from app.database.session import get_db
from app.models.models import Alert, CaregiverLink, Medication, Notification, Profile
from app.schemas.schemas import (
    CaregiverInviteRequest,
    CaregiverPreferencesUpdate,
    CaregiverRespondRequest,
)
from app.services.adherence import calculate_patient_adherence
from app.services.scheduling import process_missed_doses_and_escalations
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/caregivers", tags=["Caregivers & Escalation"])


@router.post("/invite", status_code=status.HTTP_201_CREATED)
def invite_caregiver(
    payload: CaregiverInviteRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "patient":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only patients can invite caregivers.")
    if payload.caregiver_email == current_user.email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot invite yourself as caregiver.")

    existing = (
        db.query(CaregiverLink)
        .filter(
            CaregiverLink.patient_id == current_user.id,
            CaregiverLink.caregiver_email == payload.caregiver_email,
        )
        .first()
    )
    if existing and existing.status in ("pending", "accepted"):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An invitation or active link already exists for this email.")

    caregiver_user = db.query(Profile).filter(Profile.email == payload.caregiver_email, Profile.role == "caregiver").first()

    if existing:
        existing.status = "pending"
        existing.caregiver_id = caregiver_user.id if caregiver_user else None
        existing.relationship_label = payload.relationship_label
        existing.can_view_reports = payload.can_view_reports
        existing.receive_missed_alerts = payload.receive_missed_alerts
        existing.receive_stock_alerts = payload.receive_stock_alerts
        existing.escalation_delay_minutes = payload.escalation_delay_minutes
        existing.invited_at = datetime.now(timezone.utc)
        existing.responded_at = None
        link = existing
    else:
        link = CaregiverLink(
            patient_id=current_user.id,
            caregiver_id=caregiver_user.id if caregiver_user else None,
            caregiver_email=payload.caregiver_email,
            relationship_label=payload.relationship_label,
            status="pending",
            can_view_reports=payload.can_view_reports,
            receive_missed_alerts=payload.receive_missed_alerts,
            receive_stock_alerts=payload.receive_stock_alerts,
            escalation_delay_minutes=payload.escalation_delay_minutes,
        )
        db.add(link)
    db.flush()

    if caregiver_user:
        db.add(
            Notification(
                user_id=caregiver_user.id,
                patient_id=current_user.id,
                channel="in_app",
                category="caregiver_invite",
                title="New Caregiver Invitation",
                message=f"{current_user.full_name} invited you ({payload.relationship_label}) to monitor their medication adherence.",
                language=caregiver_user.preferred_language or "en",
                dedup_key=f"invite_{link.id}_{int(datetime.now(timezone.utc).timestamp())}",
            )
        )

    db.commit()
    db.refresh(link)
    return {
        "id": link.id,
        "caregiver_email": link.caregiver_email,
        "status": link.status,
        "caregiver_registered": caregiver_user is not None,
    }


@router.get("/links")
def list_caregiver_links(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "patient":
        links = db.query(CaregiverLink).filter(CaregiverLink.patient_id == current_user.id).all()
        res = []
        for lk in links:
            cg = db.query(Profile).filter(Profile.id == lk.caregiver_id).first() if lk.caregiver_id else None
            res.append(
                {
                    "id": lk.id,
                    "caregiver_email": lk.caregiver_email,
                    "caregiver_name": cg.full_name if cg else None,
                    "relationship_label": lk.relationship_label,
                    "status": lk.status,
                    "can_view_reports": lk.can_view_reports,
                    "receive_missed_alerts": lk.receive_missed_alerts,
                    "receive_stock_alerts": lk.receive_stock_alerts,
                    "escalation_delay_minutes": lk.escalation_delay_minutes,
                    "invited_at": lk.invited_at.isoformat(),
                    "responded_at": lk.responded_at.isoformat() if lk.responded_at else None,
                }
            )
        return {"links": res}
    elif current_user.role == "caregiver":
        links = (
            db.query(CaregiverLink)
            .filter(
                (CaregiverLink.caregiver_id == current_user.id)
                | (CaregiverLink.caregiver_email == current_user.email)
            )
            .all()
        )
        res = []
        for lk in links:
            if not lk.caregiver_id:
                lk.caregiver_id = current_user.id
                db.commit()
            pt = db.query(Profile).filter(Profile.id == lk.patient_id).first()
            res.append(
                {
                    "id": lk.id,
                    "patient_id": lk.patient_id,
                    "patient_name": pt.full_name if pt else "Patient",
                    "patient_email": pt.email if pt else None,
                    "relationship_label": lk.relationship_label,
                    "status": lk.status,
                    "can_view_reports": lk.can_view_reports,
                    "receive_missed_alerts": lk.receive_missed_alerts,
                    "receive_stock_alerts": lk.receive_stock_alerts,
                    "escalation_delay_minutes": lk.escalation_delay_minutes,
                    "invited_at": lk.invited_at.isoformat(),
                }
            )
        return {"links": res}
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not applicable for admin role")


@router.post("/links/{link_id}/respond")
def respond_to_invitation(
    link_id: str,
    payload: CaregiverRespondRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "caregiver":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only caregivers can respond to invitations.")

    link = db.query(CaregiverLink).filter(CaregiverLink.id == link_id).first()
    if not link or (link.caregiver_id != current_user.id and link.caregiver_email != current_user.email):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation not found")

    link.caregiver_id = current_user.id
    link.status = "accepted" if payload.action == "accept" else "rejected"
    link.responded_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": link.id, "status": link.status}


@router.patch("/links/{link_id}")
def update_caregiver_preferences(
    link_id: str,
    payload: CaregiverPreferencesUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    link = db.query(CaregiverLink).filter(CaregiverLink.id == link_id).first()
    if not link or link.patient_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Caregiver link not found")

    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(link, field, val)
    db.commit()
    return {"id": link.id, "status": link.status}


@router.get("/patients")
def get_authorised_patients(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "caregiver":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Caregiver role required")

    links = (
        db.query(CaregiverLink)
        .filter(
            CaregiverLink.caregiver_id == current_user.id,
            CaregiverLink.status == "accepted",
        )
        .all()
    )

    patients = []
    for lk in links:
        pt = db.query(Profile).filter(Profile.id == lk.patient_id).first()
        if not pt:
            continue
        process_missed_doses_and_escalations(db, patient_id=pt.id)
        adh = calculate_patient_adherence(db, pt.id)
        risk = compute_behaviour_and_risk(db, pt.id, persist=False)
        meds = db.query(Medication).filter(Medication.patient_id == pt.id, Medication.status == "active").all()
        low_stock_meds = [m.name for m in meds if m.current_stock <= m.refill_threshold]
        active_alerts = (
            db.query(Alert)
            .filter(Alert.patient_id == pt.id, Alert.caregiver_id == current_user.id, Alert.status == "active")
            .count()
        )
        patients.append(
            {
                "patient_id": pt.id,
                "full_name": pt.full_name,
                "email": pt.email,
                "is_demo": pt.is_demo,
                "relationship_label": lk.relationship_label,
                "can_view_reports": lk.can_view_reports,
                "weekly_adherence": adh["weekly"]["adherence_percentage"],
                "overall_adherence": adh["overall"]["adherence_percentage"],
                "taken_doses": adh["weekly"]["taken_doses"],
                "missed_doses": adh["weekly"]["missed_doses"],
                "risk_score": risk["risk_score"],
                "risk_category": risk["risk_category"],
                "risk_explanation": risk["explanation"],
                "active_medication_count": len(meds),
                "low_stock_meds": low_stock_meds,
                "active_alerts_count": active_alerts,
            }
        )
    return {"patients": patients}


@router.get("/alerts")
def get_alerts(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "caregiver":
        accepted_ids = [
            lk.patient_id
            for lk in db.query(CaregiverLink)
            .filter(CaregiverLink.caregiver_id == current_user.id, CaregiverLink.status == "accepted")
            .all()
        ]
        if not accepted_ids:
            return {"alerts": []}
        rows = (
            db.query(Alert)
            .filter(Alert.caregiver_id == current_user.id, Alert.patient_id.in_(accepted_ids))
            .order_by(Alert.created_at.desc())
            .limit(100)
            .all()
        )
    elif current_user.role == "patient":
        rows = (
            db.query(Alert)
            .filter(Alert.patient_id == current_user.id)
            .order_by(Alert.created_at.desc())
            .limit(100)
            .all()
        )
    else:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not permitted")

    return {
        "alerts": [
            {
                "id": a.id,
                "patient_id": a.patient_id,
                "alert_type": a.alert_type,
                "severity": a.severity,
                "title": a.title,
                "message": a.message,
                "status": a.status,
                "acknowledged_at": a.acknowledged_at.isoformat() if a.acknowledged_at else None,
                "created_at": a.created_at.isoformat(),
            }
            for a in rows
        ]
    }


@router.post("/alerts/{alert_id}/acknowledge")
def acknowledge_alert(
    alert_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")

    allowed = (
        (current_user.role == "patient" and alert.patient_id == current_user.id)
        or (current_user.role == "caregiver" and alert.caregiver_id == current_user.id)
    )
    if not allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised to acknowledge this alert")

    alert.status = "acknowledged"
    alert.acknowledged_by = current_user.id
    alert.acknowledged_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": alert.id, "status": alert.status, "acknowledged_at": alert.acknowledged_at.isoformat()}
