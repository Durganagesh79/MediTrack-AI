-- ============================================================================
-- MediTrack AI - PostgreSQL / Supabase Complete Normalized Schema & RLS
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFILES
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('patient', 'caregiver', 'admin')),
    phone TEXT,
    preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'te')),
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    date_of_birth DATE,
    emergency_contact_note TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email);

-- 2. PRESCRIPTIONS
CREATE TABLE IF NOT EXISTS prescriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_mime_type TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
    file_hash TEXT NOT NULL,
    ocr_status TEXT NOT NULL DEFAULT 'pending' CHECK (ocr_status IN ('pending', 'processed', 'failed', 'confirmed')),
    ocr_engine TEXT,
    ocr_confidence NUMERIC(5,2),
    raw_extracted_text TEXT,
    extracted_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    confirmed_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    doctor_name TEXT,
    prescribed_date DATE,
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (patient_id, file_hash)
);

CREATE INDEX IF NOT EXISTS idx_prescriptions_patient ON prescriptions(patient_id, created_at DESC);

-- 3. MEDICATIONS
CREATE TABLE IF NOT EXISTS medications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    prescription_id UUID REFERENCES prescriptions(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    generic_name TEXT,
    strength TEXT,
    form TEXT NOT NULL DEFAULT 'tablet',
    dosage_instructions TEXT NOT NULL,
    units_per_dose NUMERIC(8,2) NOT NULL DEFAULT 1 CHECK (units_per_dose > 0),
    current_stock NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
    initial_stock NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (initial_stock >= 0),
    refill_threshold NUMERIC(10,2) NOT NULL DEFAULT 5 CHECK (refill_threshold >= 0),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'discontinued')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_medications_patient_status ON medications(patient_id, status);

-- 4. MEDICATION SCHEDULES
CREATE TABLE IF NOT EXISTS medication_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    medication_id UUID NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
    frequency_type TEXT NOT NULL CHECK (frequency_type IN ('daily', 'twice_daily', 'thrice_daily', 'weekly', 'custom')),
    scheduled_times JSONB NOT NULL DEFAULT '["08:00"]'::jsonb,
    days_of_week JSONB,
    start_date DATE NOT NULL,
    end_date DATE,
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    grace_period_minutes INTEGER NOT NULL DEFAULT 60 CHECK (grace_period_minutes >= 5 AND grace_period_minutes <= 360),
    escalation_threshold_minutes INTEGER NOT NULL DEFAULT 120 CHECK (escalation_threshold_minutes >= 15 AND escalation_threshold_minutes <= 720),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    paused_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_schedules_patient_active ON medication_schedules(patient_id, is_active);

-- 5. DOSE LOGS
CREATE TABLE IF NOT EXISTS dose_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    medication_id UUID NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
    schedule_id UUID NOT NULL REFERENCES medication_schedules(id) ON DELETE CASCADE,
    scheduled_at TIMESTAMPTZ NOT NULL,
    local_date DATE NOT NULL,
    time_slot TEXT NOT NULL CHECK (time_slot IN ('morning', 'afternoon', 'evening', 'night')),
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'TAKEN', 'MISSED', 'SKIPPED')),
    confirmed_at TIMESTAMPTZ,
    notes TEXT,
    confirmed_via TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (schedule_id, scheduled_at)
);

CREATE INDEX IF NOT EXISTS idx_dose_logs_patient_date ON dose_logs(patient_id, local_date DESC);
CREATE INDEX IF NOT EXISTS idx_dose_logs_status ON dose_logs(patient_id, status, scheduled_at);

-- 6. CAREGIVER LINKS
CREATE TABLE IF NOT EXISTS caregiver_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    caregiver_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    caregiver_email TEXT NOT NULL,
    relationship_label TEXT NOT NULL DEFAULT 'Family Caregiver',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'revoked')),
    can_view_reports BOOLEAN NOT NULL DEFAULT TRUE,
    receive_missed_alerts BOOLEAN NOT NULL DEFAULT TRUE,
    receive_stock_alerts BOOLEAN NOT NULL DEFAULT TRUE,
    escalation_delay_minutes INTEGER NOT NULL DEFAULT 120 CHECK (escalation_delay_minutes >= 15 AND escalation_delay_minutes <= 720),
    invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    responded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (patient_id, caregiver_email)
);

CREATE INDEX IF NOT EXISTS idx_caregiver_links_caregiver ON caregiver_links(caregiver_id, status);

-- 7. ALERTS
CREATE TABLE IF NOT EXISTS alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    caregiver_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    dose_log_id UUID REFERENCES dose_logs(id) ON DELETE SET NULL,
    medication_id UUID REFERENCES medications(id) ON DELETE SET NULL,
    alert_type TEXT NOT NULL CHECK (alert_type IN ('missed_dose_escalation', 'low_stock', 'consecutive_misses')),
    severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'high')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'acknowledged', 'resolved')),
    acknowledged_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMPTZ,
    dedup_key TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_patient_status ON alerts(patient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_caregiver_status ON alerts(caregiver_id, status, created_at DESC);

-- 8. RISK PREDICTIONS
CREATE TABLE IF NOT EXISTS risk_predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    risk_score INTEGER NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100),
    risk_category TEXT NOT NULL CHECK (risk_category IN ('Low', 'Moderate', 'High')),
    engine_type TEXT NOT NULL DEFAULT 'explainable_rule_v1',
    contributing_factors JSONB NOT NULL DEFAULT '[]'::jsonb,
    explanation TEXT NOT NULL,
    suggested_action TEXT NOT NULL,
    disclaimer TEXT NOT NULL,
    metrics_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_risk_predictions_patient ON risk_predictions(patient_id, computed_at DESC);

-- 9. REFILL RECORDS
CREATE TABLE IF NOT EXISTS refill_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    medication_id UUID NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
    change_type TEXT NOT NULL CHECK (change_type IN ('initial', 'dose_taken', 'refill', 'manual_adjustment')),
    quantity_delta NUMERIC(10,2) NOT NULL,
    stock_after NUMERIC(10,2) NOT NULL CHECK (stock_after >= 0),
    dose_log_id UUID REFERENCES dose_logs(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refill_records_med ON refill_records(medication_id, created_at DESC);

-- 10. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    patient_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'email')),
    category TEXT NOT NULL CHECK (category IN ('reminder', 'follow_up', 'escalation', 'stock', 'caregiver_invite')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'te')),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    email_status TEXT NOT NULL DEFAULT 'not_applicable' CHECK (email_status IN ('not_applicable', 'sent', 'skipped_unconfigured', 'failed')),
    dedup_key TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);

-- 11. VERIFIED MEDICATION SAFETY ENTRIES (Admin-managed reference)
CREATE TABLE IF NOT EXISTS medication_safety_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    drug_name TEXT NOT NULL UNIQUE,
    generic_name TEXT NOT NULL,
    active_ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
    drug_class TEXT NOT NULL,
    interactions JSONB NOT NULL DEFAULT '[]'::jsonb,
    warnings TEXT NOT NULL,
    source_name TEXT NOT NULL,
    source_url TEXT,
    is_verified BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. SYSTEM CONFIGS & LOGS (Admin-managed)
CREATE TABLE IF NOT EXISTS system_configs (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    description TEXT,
    updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    level TEXT NOT NULL CHECK (level IN ('INFO', 'WARNING', 'ERROR')),
    source TEXT NOT NULL,
    message TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- SUPABASE ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medications ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE dose_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE caregiver_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE risk_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE refill_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_safety_entries ENABLE ROW LEVEL SECURITY;

-- Helper function: checks if current authenticated user is an accepted caregiver for p_id
CREATE OR REPLACE FUNCTION is_authorised_caregiver(p_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM caregiver_links cl
        WHERE cl.patient_id = p_id
          AND cl.caregiver_id = auth.uid()
          AND cl.status = 'accepted'
    );
$$;

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM profiles p
        WHERE p.id = auth.uid()
          AND p.role = 'admin'
    );
$$;

-- Profiles policies
CREATE POLICY "profiles_select_own_or_authorised" ON profiles
    FOR SELECT USING (id = auth.uid() OR is_authorised_caregiver(id) OR is_admin());

CREATE POLICY "profiles_update_own" ON profiles
    FOR UPDATE USING (id = auth.uid() OR is_admin());

-- Patient-owned clinical tables: Patient owns, accepted Caregiver can read, Admin can audit
CREATE POLICY "prescriptions_patient_access" ON prescriptions
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());

CREATE POLICY "medications_patient_all" ON medications
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());
CREATE POLICY "medications_caregiver_read" ON medications
    FOR SELECT USING (is_authorised_caregiver(patient_id));

CREATE POLICY "schedules_patient_all" ON medication_schedules
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());
CREATE POLICY "schedules_caregiver_read" ON medication_schedules
    FOR SELECT USING (is_authorised_caregiver(patient_id));

CREATE POLICY "dose_logs_patient_all" ON dose_logs
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());
CREATE POLICY "dose_logs_caregiver_read" ON dose_logs
    FOR SELECT USING (is_authorised_caregiver(patient_id));

CREATE POLICY "risk_predictions_patient_all" ON risk_predictions
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());
CREATE POLICY "risk_predictions_caregiver_read" ON risk_predictions
    FOR SELECT USING (is_authorised_caregiver(patient_id));

CREATE POLICY "refill_records_patient_all" ON refill_records
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());
CREATE POLICY "refill_records_caregiver_read" ON refill_records
    FOR SELECT USING (is_authorised_caregiver(patient_id));

-- Caregiver links: patient manages invites, caregiver can read & accept/reject their own invite
CREATE POLICY "caregiver_links_select" ON caregiver_links
    FOR SELECT USING (patient_id = auth.uid() OR caregiver_id = auth.uid() OR is_admin());
CREATE POLICY "caregiver_links_patient_manage" ON caregiver_links
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());
CREATE POLICY "caregiver_links_caregiver_respond" ON caregiver_links
    FOR UPDATE USING (caregiver_id = auth.uid());

-- Alerts: patient and authorised caregiver can view; caregiver/patient can acknowledge
CREATE POLICY "alerts_select" ON alerts
    FOR SELECT USING (patient_id = auth.uid() OR (caregiver_id = auth.uid() AND is_authorised_caregiver(patient_id)));
CREATE POLICY "alerts_update" ON alerts
    FOR UPDATE USING (patient_id = auth.uid() OR (caregiver_id = auth.uid() AND is_authorised_caregiver(patient_id)));

-- Notifications: strictly owner
CREATE POLICY "notifications_owner" ON notifications
    FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Safety entries: readable by authenticated users, writable by admins
CREATE POLICY "safety_entries_read" ON medication_safety_entries
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "safety_entries_admin_write" ON medication_safety_entries
    FOR ALL USING (is_admin()) WITH CHECK (is_admin());
