from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.database.seed import seed_database
from app.database.session import Base, SessionLocal, engine
from app.routers import admin, analytics, auth, caregivers, doses, medications, prescriptions, schedules


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="MediTrack AI API",
    description=(
        "Intelligent Medication Adherence, Predictive Healthcare Monitoring and Caregiver Management Platform. "
        "Note: Adherence risk predictions and medication safety checks are decision-support tools, not medical diagnoses."
    ),
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def safe_global_exception_handler(request: Request, exc: Exception):
    # Never leak stack traces or internal DB details to API callers
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred. Please try again."},
    )


@app.get("/api/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "auth_mode": settings.AUTH_MODE,
        "database_mode": "postgresql" if settings.is_supabase_db else "sqlite_local",
        "gemini_configured": settings.is_gemini_configured,
        "smtp_configured": settings.is_smtp_configured,
    }


app.include_router(auth.router)
app.include_router(medications.router)
app.include_router(prescriptions.router)
app.include_router(schedules.router)
app.include_router(doses.router)
app.include_router(analytics.router)
app.include_router(caregivers.router)
app.include_router(admin.router)
