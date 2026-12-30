# MediTrack AI

**"Don't Just Remind. Predict, Understand and Prevent Missed Medication."**  
*"Smarter Medication. Better Adherence. Healthier Living."*

MediTrack AI is an intelligent chronic-care medication adherence, predictive monitoring, and consent-based caregiver coordination platform built with **React**, **Vite**, **Tailwind CSS**, **FastAPI**, **SQLAlchemy / PostgreSQL (Supabase)**, **Tesseract OCR**, **Scikit-learn**, and **ReportLab**, featuring **Light & Dark modes**, **PWA support**, and **bilingual English + Telugu voice accessibility**.

---

## Live Deployment

| Service | URL | Notes |
|---|---|---|
| **Frontend Web App (Vercel)** | https://meditrack-ai-psi.vercel.app | Primary production link (React + Vite PWA) |
| **Vercel Team Alias** | https://meditrack-ai-dn208780-8885.vercel.app | Alternate Vercel alias |
| **Backend API (Render Docker)** | https://meditrack-ai-jgzb.onrender.com | FastAPI + Tesseract OCR container |
| **Interactive API Docs (Swagger)** | https://meditrack-ai-jgzb.onrender.com/docs | OpenAPI specification |
| **Health Check** | https://meditrack-ai-psi.vercel.app/api/health | Proxied via Vercel `/api` rewrite |

> **Cold-Start Note:** The Render backend runs on the free tier and sleeps after inactivity, so the first request after idle time can take ~30–40 seconds to wake up. `AuthPage` automatically wakes `/api/health` on load and retries transient cold-start responses. Currently, Render runs with ephemeral local SQLite (`meditrack.db`) for stateless demonstration unless `DATABASE_URL` (Supabase PostgreSQL) is configured.

---

## Quick Demo Login (Synthetic Isolated Dataset)

One-click **Quick Demo Login** cards are available directly on the login screen (`https://meditrack-ai-psi.vercel.app`):

| Role | Name | Email | Password |
|---|---|---|---|
| **Patient** | Ramesh Kumar *(Synthetic Demo Patient)* | `patient.demo@meditrack.ai` | `DemoPass@123` |
| **Caregiver** | Anitha Devi *(Demo Caregiver)* | `caregiver.demo@meditrack.ai` | `DemoCare@123` |
| **Admin** | Dr. Kavitha Rao *(Platform Admin)* | `admin@meditrack.ai` | `Admin@123` |

*(Demo data is explicitly tagged `is_demo=true` and isolated from newly registered patient accounts.)*

---

## Core Features

1. **AI Prescription Scanner (OCR)** (`backend/app/ai/ocr_engine.py`)
   - Supports **JPG, JPEG, PNG, and PDF** uploads up to **10 MB**.
   - Extracts text via `pdfplumber` (digital PDFs) and `pypdfium2` + `pytesseract` / Tesseract OCR (images and scanned PDFs), reporting OCR confidence scores.
   - Prevents duplicate uploads per patient using SHA-256 `file_hash`.
   - Displays editable extracted fields (medicine name, strength, dosage instructions, frequency, duration) requiring **explicit patient review and confirmation** before creating active schedules—never auto-activates uncertain prescriptions or invents dosages.

2. **Smart Medication Scheduling** (`backend/app/services/scheduling.py`)
   - Timezone-aware recurring schedules (`daily`, `twice_daily`, `thrice_daily`, `weekly`, `custom`) with start/end dates, pause/discontinue controls, and configurable grace/escalation windows.
   - Daily timeline alongside weekly and monthly calendar views, upcoming doses, and completed dose lists.

3. **Dose Tracking (`PENDING` / `TAKEN` / `MISSED` / `SKIPPED`)**
   - One-tap taken/skipped confirmations with timestamps, optional patient notes, and duplicate-confirmation prevention.
   - Automatically classifies eligible unresolved past doses as `MISSED` after `grace_period_minutes` without prematurely marking future doses as missed.

4. **Adherence Analytics** (`backend/app/services/adherence.py`)
   - Computes real database-backed adherence using `(Taken Eligible Doses / Total Eligible Scheduled Doses) × 100` (with explicit separation of `SKIPPED` doses).
   - Tracks today, weekly, monthly, and overall percentages, 14-day historical trends, and consistency badges (*First Week Completed*, *Seven-Day Consistency*, *Monthly Progress*, *Consistency Champion*).

5. **Explainable Predictive Missed-Dose Engine & Behaviour Profile** (`backend/app/ai/predictive_engine.py`)
   - Deterministic, explainable prototype scoring engine (**0–29 Low**, **30–59 Moderate**, **60–100 High**) analyzing historical miss rate, vulnerable time slots (`morning`, `afternoon`, `evening`, `night`), 7-day trend delta, consecutive misses, and weekday vs. weekend variance.
   - Optional Scikit-learn `LogisticRegression` trend prototype activates automatically once `>= 20` resolved doses exist.
   - Includes a time-slot adherence heatmap, contributing factors, plain-language explanations, and clinical disclaimers (never modifies prescriptions or presents prototype scores as diagnoses).

6. **Smart Medicine Inventory**
   - Tracks `current_stock`, `initial_stock`, `units_per_dose`, `refill_threshold`, estimated remaining days, and run-out dates.
   - Automatically decrements stock **only** on confirmed `TAKEN` doses (never on missed/skipped doses), records `refill_records`, and raises low-stock warnings until patient-confirmed refills.

7. **Consent-Based Caregiver Coordination & Escalation**
   - Patient-initiated caregiver invitations by email with granular permissions (`can_view_reports`, `receive_missed_alerts`, `receive_stock_alerts`) and configurable `escalation_delay_minutes`.
   - Generates deduplicated follow-up and caregiver escalation alerts (`alerts` & `notifications`) with caregiver acknowledgement and optional SMTP email delivery when credentials are configured.

8. **Bilingual Accessibility (English + Telugu) & Voice Reminders** (`frontend/src/utils/i18n.js`, `voice.js`)
   - Consistent English (`en`) and Telugu (`te`) UI switching and voice reminders via browser `SpeechSynthesis` and `SpeechRecognition` with full manual fallback.

9. **Doctor Visit PDF Summaries** (`backend/app/services/pdf_report.py`)
   - Generates downloadable weekly and monthly clinical PDF reports with **ReportLab** containing patient profile metadata, medication breakdown, adherence metrics, repeated missed-dose patterns, and generation timestamp.

10. **Medication Safety Checker** (`backend/app/ai/safety_checker.py`)
    - Checks active medications against an admin-managed verified safety catalog (DailyMed / FDA label references) for potential drug interactions, duplicate active ingredients, and missing strength/instruction warnings—never inventing interactions or claiming absolute safety.

11. **Controlled AI Medication Assistant** (`backend/app/ai/assistant.py`)
    - Grounded strictly in the patient's verified schedules, dose logs, adherence metrics, and stock records (uses Gemini API when `GEMINI_API_KEY` is set, with a deterministic schedule-grounded fallback otherwise). Redirects unsafe clinical questions to qualified healthcare professionals.

12. **Premium UI/UX, Light & Dark Modes, and PWA**
    - Cohesive healthcare SaaS design system (`frontend/src/styles/tokens.css`), desktop sidebar + mobile bottom navigation, and installable PWA (`manifest.webmanifest`, `sw.js`, `offline.html`). Service worker caches **only** static shell assets and explicitly excludes `/api/*` endpoints to protect health data.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite 6, Tailwind CSS 4, React Router 6, Axios, Lucide React, Recharts, React Hook Form, Zod, Web Speech API |
| **Backend** | Python 3.12, FastAPI, Pydantic, SQLAlchemy 2, PyJWT, Uvicorn |
| **AI / OCR / Reporting** | Tesseract OCR (`pytesseract`), `pdfplumber`, `pypdfium2`, Pillow, Scikit-learn, NumPy, Google GenAI SDK (`google-genai`, optional), ReportLab |
| **Database** | PostgreSQL (Supabase + Row Level Security via `database/schema.sql`) / SQLite (`meditrack.db` local fallback) |
| **Deployment** | Frontend on **Vercel** (proxied `/api/*` via `frontend/vercel.json`), Backend on **Render** (`backend/Dockerfile` + `render.yaml`) |

---

## User Roles & Access Control

Server-side RBAC is enforced in FastAPI dependencies (`backend/app/utils/security.py`) alongside PostgreSQL Row Level Security policies (`database/schema.sql`):

- **Patient:** Manages personal profile/language, uploads and confirms prescriptions, manages medicines/schedules/inventory, logs taken/skipped doses, downloads PDF reports, invites/revokes caregivers, uses AI assistant & analytics.
- **Caregiver:** Views **only** explicitly authorised accepted patients (`caregiver_links.status = 'accepted'`), reviews adherence summaries/reports according to consent flags, monitors missed-dose/stock escalation alerts, and acknowledges alerts.
- **Administrator:** Manages user activation status, platform statistics, system thresholds/configs, verified medication safety catalog entries, and system audit logs.

---

## Database Schema (`database/schema.sql`)

Normalized UUID-based schema with foreign keys, validation constraints, indexes, and Supabase RLS policies (`is_authorised_caregiver`):

1. `profiles`
2. `prescriptions`
3. `medications`
4. `medication_schedules`
5. `dose_logs`
6. `caregiver_links`
7. `alerts`
8. `risk_predictions`
9. `refill_records`
10. `notifications`
11. `medication_safety_entries`
12. `system_configs`
13. `system_logs`

---

## Repository Structure

```text
MediTrack-AI/
├── backend/
│   ├── app/
│   │   ├── ai/                  # ocr_engine.py, predictive_engine.py, safety_checker.py, assistant.py
│   │   ├── database/            # session.py, seed.py (catalog + isolated demo dataset)
│   │   ├── models/              # SQLAlchemy ORM models
│   │   ├── routers/             # auth, medications, prescriptions, schedules, doses, analytics, caregivers, admin
│   │   ├── schemas/             # Pydantic request/response schemas
│   │   ├── services/            # scheduling.py, adherence.py, pdf_report.py
│   │   ├── utils/               # security.py (JWT, PBKDF2 hashing, RBAC guards)
│   │   ├── config.py
│   │   └── main.py
│   ├── tests/
│   │   └── test_meditrack_e2e.py
│   ├── Dockerfile               # Python 3.12-slim + tesseract-ocr + uvicorn
│   └── requirements.txt
├── frontend/
│   ├── public/                  # manifest.webmanifest, sw.js, offline.html, icons/
│   ├── src/
│   │   ├── components/          # UI design system primitives + AddMedicationModal
│   │   ├── context/             # AuthContext, ThemeContext (light/dark)
│   │   ├── layouts/             # DashboardLayout (responsive sidebar + mobile nav)
│   │   ├── pages/               # Patient, Caregiver, Admin, Auth, Analytics, OCR, Inventory, Reports, Assistant, Settings
│   │   ├── services/            # api.js (Axios + cold-start retries + Vercel same-origin routing)
│   │   ├── styles/              # tokens.css, global.css, components.css, layout.css, responsive.css, typography.css
│   │   └── utils/               # i18n.js (English/Telugu), voice.js
│   ├── vercel.json              # Same-origin /api/* rewrite to Render + SPA fallback
│   ├── vite.config.js
│   └── package.json
├── database/
│   ├── schema.sql
│   └── migrations/001_initial_schema.sql
├── docs/
│   ├── api-documentation.md
│   ├── architecture.md
│   └── setup-guide.md
├── .env.example
├── render.yaml
└── README.md
```

---

## Local Setup & Testing

### 1. Backend (FastAPI)
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
- Swagger UI: `http://127.0.0.1:8000/docs`
- Uses `backend/meditrack.db` (SQLite) automatically if `DATABASE_URL` is unset.

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
- Opens at `http://localhost:5173` (Vite proxies `/api` to `http://127.0.0.1:8000`).

### 3. Run End-to-End Backend Tests & Frontend Build
```bash
python -m pytest backend/tests/test_meditrack_e2e.py -v
npm --prefix frontend run build
```

---

## Deployment Architecture

- **Backend (Render Docker):** Configured via `render.yaml` (`rootDir: backend`, `dockerfilePath: ./Dockerfile`), installing `tesseract-ocr` and serving `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`.
- **Frontend (Vercel):** Built from `frontend/` (`npm run build` -> `dist/`). `frontend/vercel.json` rewrites `/api/:path*` to `https://meditrack-ai-jgzb.onrender.com/api/:path*` so API calls remain same-origin on Vercel without browser CORS issues (`VITE_API_URL=/api`).
- **Environment Reference:** See [`.env.example`](.env.example) and [`docs/setup-guide.md`](docs/setup-guide.md) for optional PostgreSQL (`DATABASE_URL`), Supabase (`SUPABASE_*`), Gemini (`GEMINI_API_KEY`), and SMTP (`SMTP_*`) variables.

---

## Healthcare Safety & Privacy Disclaimer

MediTrack AI is designed as a medication adherence, scheduling, and caregiver coordination tool. It **does not** provide medical diagnoses, alter prescribed dosages, or replace professional clinical judgment. Always consult a qualified healthcare professional regarding symptoms, side effects, drug interactions, or treatment changes.
