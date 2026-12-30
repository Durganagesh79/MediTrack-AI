# MediTrack AI — Setup & Deployment Guide

## 1. Local Development Setup

### Backend (FastAPI)
```powershell
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
- Swagger UI: `http://127.0.0.1:8000/docs`
- Default local database: `backend/meditrack.db` (SQLite, auto-created & seeded with verified drug safety catalog and isolated synthetic demo accounts).

### Frontend (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```
- Frontend URL: `http://localhost:5173` (proxies `/api` to `http://127.0.0.1:8000`).

## 2. Production Deployment

### Live Deployed Endpoints
- **Frontend (Vercel):** `https://meditrack-ai-psi.vercel.app` (alias: `https://meditrack-ai-dn208780-8885.vercel.app`)
- **Backend API (Render):** `https://meditrack-ai-jgzb.onrender.com`
- **Swagger UI:** `https://meditrack-ai-jgzb.onrender.com/docs`

### Database (Supabase — Optional for Persistent Storage)
1. Create a Supabase project.
2. Execute `database/schema.sql` in the Supabase SQL Editor to create all tables, indexes, and Row Level Security (RLS) policies.
3. Copy your Supabase Pooler Postgres `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_JWT_SECRET`.
*(Without `DATABASE_URL`, the Render container runs ephemeral local SQLite `meditrack.db` seeded with synthetic demo accounts and the verified drug catalog.)*

### Backend (Render Docker)
1. Connect your repository to Render using `render.yaml` (`runtime: docker`, `rootDir: backend`, `dockerfilePath: ./Dockerfile`).
2. Set `APP_ENV=production`, `AUTH_MODE=local`, and `SECRET_KEY` (and optionally `DATABASE_URL`, `CORS_ORIGINS`, `GEMINI_API_KEY`, and `SMTP_*`).

### Frontend (Vercel)
1. Import the `frontend/` directory in Vercel (`frontend/vercel.json` proxies `/api/:path*` to `https://meditrack-ai-jgzb.onrender.com/api/:path*` and handles SPA routing).
2. Keep `VITE_API_URL=/api` so browser requests stay same-origin through Vercel's rewrite proxy without CORS issues.
