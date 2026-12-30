# MediTrack AI

**"Don't Just Remind. Predict, Understand and Prevent Missed Medication."**

MediTrack AI is an intelligent chronic-care medication adherence, predictive monitoring, and consent-based caregiver coordination platform built with React, Tailwind CSS, FastAPI, PostgreSQL/Supabase, Tesseract OCR, Scikit-learn, ReportLab, and bilingual English + Telugu voice accessibility.

## Live Deployment
- **Frontend Web App (Vercel):** https://meditrack-ai-psi.vercel.app
- **Vercel Team Alias:** https://meditrack-ai-dn208780-8885.vercel.app
- **Backend API (Render):** https://meditrack-ai-jgzb.onrender.com
- **API Documentation (Swagger UI):** https://meditrack-ai-jgzb.onrender.com/docs

> **Note:** The Render backend runs on the free tier and may take ~30–40 seconds to wake up on the first request after inactivity. Synthetic quick-demo login options (`Patient`, `Caregiver`, and `Admin`) are available directly on the login screen.

## Key Capabilities
- **AI Prescription Scanner (OCR):** JPG, JPEG, PNG, and PDF upload with Tesseract OCR + `pdfplumber` extraction, SHA-256 duplicate prevention, confidence scoring, and mandatory patient review/confirmation before activation.
- **Smart Scheduling & Dose Tracking:** Timezone-aware daily/weekly/monthly schedules with `PENDING`, `TAKEN`, `MISSED`, and `SKIPPED` tracking, duplicate-confirmation protection, and automatic grace-period classification.
- **Explainable Predictive Missed-Dose Engine:** Deterministic prototype risk scoring (`0–29 Low`, `30–59 Moderate`, `60–100 High`) with contributing factor breakdown, behavioural heatmap, and optional Scikit-learn trend check.
- **Smart Medicine Inventory:** Automatic stock decrement on confirmed `TAKEN` doses (never on skipped/missed), run-out date estimation, and patient-confirmed refills.
- **Consent-Based Caregiver Escalation:** Patient invitations, granular sharing permissions, automated missed-dose escalation alerts, low-stock alerts, and alert acknowledgement.
- **Bilingual Accessibility (English + Telugu):** UI localization + Web Speech API voice reminders and voice dose confirmation with manual fallback.
- **Doctor Visit PDF Summaries:** ReportLab-generated weekly and monthly clinical summaries with adherence charts and patient notes.
- **Medication Safety Checker & Controlled AI Assistant:** Verified FDA/DailyMed-referenced catalog checks and strictly data-grounded schedule assistant with clinical safety guardrails.

## Quick Start
See [docs/setup-guide.md](docs/setup-guide.md) and `.env.example`.

## Run Tests
```powershell
python -m pytest backend/tests/test_meditrack_e2e.py -v
```
