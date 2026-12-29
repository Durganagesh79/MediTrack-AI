from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import CaregiverLink, Profile, SystemLog
from app.schemas.schemas import (
    AuthResponse,
    LoginRequest,
    ProfileOut,
    ProfileUpdateRequest,
    RegisterRequest,
)
from app.utils.security import create_access_token, get_current_user, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(Profile).filter(Profile.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    user = Profile(
        email=payload.email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
        phone=payload.phone,
        preferred_language=payload.preferred_language,
        timezone=payload.timezone,
        is_demo=False,
    )
    db.add(user)
    db.flush()

    # Link any pending caregiver invitations addressed to this email
    if payload.role == "caregiver":
        pending_links = (
            db.query(CaregiverLink)
            .filter(CaregiverLink.caregiver_email == payload.email, CaregiverLink.caregiver_id.is_(None))
            .all()
        )
        for link in pending_links:
            link.caregiver_id = user.id

    db.add(
        SystemLog(
            level="INFO",
            source="auth.register",
            message=f"Registered new {payload.role} account",
            user_id=user.id,
        )
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email, user.role)
    return AuthResponse(access_token=token, user=ProfileOut.model_validate(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(Profile).filter(Profile.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated by an administrator",
        )

    token = create_access_token(user.id, user.email, user.role)
    return AuthResponse(access_token=token, user=ProfileOut.model_validate(user))


@router.post("/logout")
def logout(current_user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    db.add(
        SystemLog(
            level="INFO",
            source="auth.logout",
            message="User logged out",
            user_id=current_user.id,
        )
    )
    db.commit()
    return {"message": "Logged out successfully"}


@router.get("/me", response_model=ProfileOut)
def get_profile(current_user: Profile = Depends(get_current_user)):
    return ProfileOut.model_validate(current_user)


@router.patch("/me", response_model=ProfileOut)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return ProfileOut.model_validate(current_user)


@router.get("/demo-accounts")
def get_demo_accounts():
    """Returns clearly labeled synthetic demonstration credentials for evaluators."""
    return {
        "note": "Synthetic demonstration accounts are isolated from real registered patient records.",
        "accounts": [
            {
                "role": "patient",
                "label": "Ramesh Kumar (Synthetic Demo Patient)",
                "email": "patient.demo@meditrack.ai",
                "password": "DemoPass@123",
            },
            {
                "role": "caregiver",
                "label": "Anitha Devi (Demo Caregiver)",
                "email": "caregiver.demo@meditrack.ai",
                "password": "DemoCare@123",
            },
            {
                "role": "admin",
                "label": "Dr. Kavitha Rao (Platform Admin)",
                "email": "admin@meditrack.ai",
                "password": "Admin@123",
            },
        ],
    }
