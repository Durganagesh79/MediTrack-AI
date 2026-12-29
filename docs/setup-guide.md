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

### Database (Supabase)
1. Create a Supabase project.
2. Execute `database/schema.sql` in the Supabase SQL Editor to create all tables, indexes, and Row Level Security (RLS) policies.
3. Copy your Supabase Pooler Postgres `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_JWT_SECRET`.

### Backend (Render)
1. Connect your repository to Render using `render.yaml`.
2. Set `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS` (your Vercel URL), and optionally `GEMINI_API_KEY` and `SMTP_*` environment variables.

### Frontend (Vercel)
1. Import the `frontend/` directory in Vercel (`frontend/vercel.json` handles SPA routing).
2. Set `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
