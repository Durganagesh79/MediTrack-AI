# MediTrack AI — Architecture Guide

## System Overview
MediTrack AI is a full-stack chronic-care medication adherence platform structured into three decoupled layers:

1. **Frontend (React + Vite + Tailwind CSS + PWA)**
   - Role-aware routing (`/dashboard`, `/prescriptions`, `/medications`, `/calendar`, `/analytics`, `/assistant`, `/caregivers`, `/caregiver`, `/admin`).
   - Bilingual UI (`en` / `te` Telugu) and browser Web Speech API (`SpeechSynthesis` + `SpeechRecognition` with manual fallback).
   - Progressive Web App (`manifest.webmanifest`, `sw.js`, `offline.html`): caches ONLY static shell resources and explicitly bypasses `/api/*` so sensitive medical records are never cached insecurely offline.

2. **Backend (Python FastAPI + SQLAlchemy + ReportLab + Tesseract OCR + Scikit-learn)**
   - REST APIs protected by HS256 JWT (local PBKDF2-HMAC-SHA256 auth or Supabase Auth JWT verification).
   - Strict server-side RBAC (`patient`, `caregiver`, `admin`) and patient isolation checks (`verify_patient_read_access` / `verify_patient_write_access`).
   - **OCR Engine**: `pdfplumber` for digital PDFs + `pypdfium2` + `pytesseract` (Tesseract OCR) for scanned images/PDFs; never auto-activates prescriptions or invents dosages.
   - **Explainable Predictive Missed-Dose Engine**: Deterministic scoring (`0-29 Low`, `30-59 Moderate`, `60-100 High`) evaluating miss frequency, vulnerable time slots, 7-day trend delta, consecutive misses, weekday/weekend variance, and confirmation latency, with optional Scikit-learn LogisticRegression check when `>= 20` resolved doses exist.
   - **Caregiver Escalation Workflow**: Timezone-aware missed-dose classification after `grace_period_minutes` -> patient follow-up notification -> deduplicated caregiver escalation alerts after `escalation_delay_minutes`.

3. **Database (PostgreSQL / Supabase with Row Level Security)**
   - Canonical normalized schema in `database/schema.sql` covering all 10+ clinical & operational tables with UUID primary keys, foreign keys, unique dedup constraints, and Supabase RLS policies (`is_authorised_caregiver(patient_id)`).
   - Zero-config local SQLite persistence (`meditrack.db`) for offline/hackathon development, seamlessly switching to Supabase PostgreSQL via `DATABASE_URL`.
