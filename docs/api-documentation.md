# MediTrack AI — API Documentation

Interactive OpenAPI / Swagger UI is automatically served by FastAPI at `/docs` (and ReDoc at `/redoc`).

## Key Endpoints

### Health & Auth
- `GET /api/health` — Backend status, DB backend mode, Gemini/SMTP configuration state.
- `POST /api/auth/register` — Register a `patient` or `caregiver` account.
- `POST /api/auth/login` — Authenticate and receive JWT bearer token.
- `POST /api/auth/logout` — Log session sign-out.
- `GET /api/auth/me` / `PATCH /api/auth/me` — Read or update user profile, language (`en`/`te`), and timezone.
- `GET /api/auth/demo-accounts` — Lists isolated synthetic demo credentials.

### Medications & Inventory
- `GET /api/medications` — List patient's medications (or authorised patient's for caregivers).
- `POST /api/medications` — Add a medication and initial stock record.
- `PATCH /api/medications/{med_id}` — Edit, pause, or discontinue a medication.
- `DELETE /api/medications/{med_id}` — Remove a medication.
- `POST /api/medications/{med_id}/refill` — Patient-confirmed stock refill.
- `GET /api/medications/{med_id}/inventory` — Stock metrics, estimated run-out date, and refill history.

### Prescriptions (OCR)
- `POST /api/prescriptions/upload` — Upload JPG/JPEG/PNG/PDF (max 10 MB), reject duplicates by SHA-256, run OCR extraction.
- `GET /api/prescriptions` — List prescription uploads and OCR status.
- `POST /api/prescriptions/{id}/confirm` — Confirm patient-reviewed items and optionally generate medication schedules.

### Schedules & Dose Tracking
- `GET /api/schedules/today` — Materialize today's timezone-aware doses, process overdue missed doses, return upcoming & completed lists.
- `GET /api/schedules/calendar?view=daily|weekly|monthly` — Calendar schedule view.
- `POST /api/schedules` / `PATCH /api/schedules/{id}` / `DELETE /api/schedules/{id}` — Manage recurring schedules.
- `POST /api/doses/{dose_id}/take` — Confirm dose taken (prevents duplicates, decrements stock, triggers low-stock alert if needed).
- `POST /api/doses/{dose_id}/skip` — Mark dose skipped with optional note (does not decrement stock).
- `GET /api/doses/history` — Filterable dose log history.

### Analytics, AI, Safety & Reports
- `GET /api/analytics/adherence` — Today/weekly/monthly/overall adherence %, time-slot breakdown, 14-day trend, and consistency badges.
- `GET /api/analytics/risk` — Explainable predictive missed-dose score, factors, behaviour profile, and heatmap.
- `GET /api/analytics/safety` — Verified interaction, duplicate active ingredient, and missing-field safety checks.
- `POST /api/analytics/assistant` — Controlled AI schedule assistant (Gemini API when configured, verified local fallback otherwise).
- `GET /api/analytics/report/pdf?period=weekly|monthly` — Downloadable ReportLab Doctor Visit PDF summary.

### Caregivers & Admin
- `POST /api/caregivers/invite`, `GET /api/caregivers/links`, `POST /api/caregivers/links/{id}/respond`, `PATCH /api/caregivers/links/{id}`
- `GET /api/caregivers/patients`, `GET /api/caregivers/alerts`, `POST /api/caregivers/alerts/{id}/acknowledge`
- `GET /api/notifications`, `POST /api/notifications/{id}/read`
- `GET /api/admin/stats`, `GET /api/admin/users`, `PATCH /api/admin/users/{id}/status`, `GET/POST/DELETE /api/admin/safety-catalog`, `GET /api/admin/logs`
