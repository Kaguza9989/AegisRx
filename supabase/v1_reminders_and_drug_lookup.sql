-- ============================================================================
-- AegisRx v1 — Migration Tra cứu Thuốc, Lịch nhắc Web Push, Nhật ký Uống thuốc
-- & Sự đồng ý nhận thông báo (Idempotent — chạy lại nhiều lần an toàn)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. ĐẢM BẢO BẢNG THUỐC & HOẠT CHẤT + BỔ SUNG CỘT CHUYÊN KHẢO TRA CỨU
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.active_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  max_daily_mg numeric,
  max_daily_mg_per_kg numeric,
  category text,
  warning_note text
);

CREATE TABLE IF NOT EXISTS public.drugs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid REFERENCES public.clinics(id) ON DELETE CASCADE,
  code text NOT NULL,
  brand_name text NOT NULL,
  dosage_form text,
  unit text NOT NULL DEFAULT 'viên',
  meal_timing text NOT NULL DEFAULT 'AFTER_MEAL'
    CHECK (meal_timing IN ('BEFORE_MEAL', 'AFTER_MEAL', 'ANYTIME')),
  default_doses_per_day integer NOT NULL DEFAULT 2,
  unit_price numeric NOT NULL DEFAULT 0,
  is_global boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.drug_ingredients (
  drug_id uuid NOT NULL REFERENCES public.drugs(id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL REFERENCES public.active_ingredients(id) ON DELETE CASCADE,
  amount_mg numeric NOT NULL DEFAULT 0,
  PRIMARY KEY (drug_id, ingredient_id)
);

CREATE TABLE IF NOT EXISTS public.ingredient_interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ingredient_a_id uuid NOT NULL REFERENCES public.active_ingredients(id) ON DELETE CASCADE,
  ingredient_b_id uuid NOT NULL REFERENCES public.active_ingredients(id) ON DELETE CASCADE,
  severity text NOT NULL CHECK (severity IN ('SEVERE', 'MODERATE', 'MILD')),
  min_separation_hours numeric,
  mechanism text,
  clinical_advice text
);

ALTER TABLE public.drugs
  ADD COLUMN IF NOT EXISTS indications text,
  ADD COLUMN IF NOT EXISTS dosage_guide text,
  ADD COLUMN IF NOT EXISTS contraindications text,
  ADD COLUMN IF NOT EXISTS side_effects text,
  ADD COLUMN IF NOT EXISTS reference_source text,
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'PENDING_REVIEW',
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'drugs_review_status_check'
      AND conrelid = 'public.drugs'::regclass
  ) THEN
    ALTER TABLE public.drugs
      ADD CONSTRAINT drugs_review_status_check
      CHECK (review_status IN ('VERIFIED', 'PENDING_REVIEW'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_drugs_brand_name_lower
  ON public.drugs (lower(brand_name));
CREATE INDEX IF NOT EXISTS idx_drugs_code_lower
  ON public.drugs (lower(code));
CREATE INDEX IF NOT EXISTS idx_active_ingredients_name_lower
  ON public.active_ingredients (lower(name));
CREATE INDEX IF NOT EXISTS idx_active_ingredients_code_lower
  ON public.active_ingredients (lower(code));

-- ----------------------------------------------------------------------------
-- 2. SỰ ĐỒNG Ý NHẬN THÔNG BÁO (public.notification_consents)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  clinic_id uuid NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('WEB_PUSH', 'ZALO')),
  is_granted boolean NOT NULL DEFAULT false,
  timezone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  device_platform text,
  consented_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_consents_rx_channel_unique UNIQUE (prescription_id, channel)
);

CREATE INDEX IF NOT EXISTS idx_notification_consents_clinic_id
  ON public.notification_consents(clinic_id);
CREATE INDEX IF NOT EXISTS idx_notification_consents_rx_id
  ON public.notification_consents(prescription_id);

-- ----------------------------------------------------------------------------
-- 3. ĐĂNG KÝ THIẾT BỊ WEB PUSH (public.push_subscriptions — server-only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consent_id uuid REFERENCES public.notification_consents(id) ON DELETE CASCADE,
  prescription_id uuid NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  clinic_id uuid NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  user_agent text,
  is_active boolean NOT NULL DEFAULT true,
  last_notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_subscriptions_rx_endpoint_unique UNIQUE (prescription_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_active_rx
  ON public.push_subscriptions(prescription_id)
  WHERE is_active = true;

-- ----------------------------------------------------------------------------
-- 4. LỊCH NHẮC UỐNG THUỐC (public.medication_reminder_schedules)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.medication_reminder_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  clinic_id uuid NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  period text NOT NULL CHECK (period IN ('MORNING', 'NOON', 'EVENING')),
  remind_time text NOT NULL CHECK (remind_time ~ '^\d{2}:\d{2}$'),
  timezone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  start_date date NOT NULL,
  end_date date NOT NULL,
  drugs_summary jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'CANCELLED')),
  schedule_version integer NOT NULL DEFAULT 1,
  last_sent_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT medication_reminder_schedules_rx_period_unique UNIQUE (prescription_id, period)
);

CREATE INDEX IF NOT EXISTS idx_reminder_schedules_active
  ON public.medication_reminder_schedules(status, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_clinic
  ON public.medication_reminder_schedules(clinic_id);

-- ----------------------------------------------------------------------------
-- 5. NHẬT KÝ UỐNG THUỐC — BỔ SUNG TRẠNG THÁI TAKEN / MISSED & NGUỒN
-- ----------------------------------------------------------------------------
ALTER TABLE public.prescription_dose_logs
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'TAKEN',
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'PATIENT_WEB',
  ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'prescription_dose_logs_status_check'
      AND conrelid = 'public.prescription_dose_logs'::regclass
  ) THEN
    ALTER TABLE public.prescription_dose_logs
      ADD CONSTRAINT prescription_dose_logs_status_check
      CHECK (status IN ('TAKEN', 'MISSED'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'prescription_dose_logs_source_check'
      AND conrelid = 'public.prescription_dose_logs'::regclass
  ) THEN
    ALTER TABLE public.prescription_dose_logs
      ADD CONSTRAINT prescription_dose_logs_source_check
      CHECK (source IN ('PATIENT_WEB', 'PUSH_ACTION', 'AUTO_MISSED', 'CLINIC'));
  END IF;
END $$;

UPDATE public.prescription_dose_logs
SET status = CASE WHEN taken THEN 'TAKEN' ELSE 'MISSED' END
WHERE status IS DISTINCT FROM (CASE WHEN taken THEN 'TAKEN' ELSE 'MISSED' END);

-- ----------------------------------------------------------------------------
-- 6. BẢO MẬT HÀNG (RLS) & KHÓA LỖ HỔNG ĐỌC TRỰC TIẾP TỪ ANON
--    Mọi truy cập công khai từ /p/[shareToken] đi qua Server Route đã xác thực cookie.
-- ----------------------------------------------------------------------------
ALTER TABLE public.notification_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medication_reminder_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_dose_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_home_vitals ENABLE ROW LEVEL SECURITY;

-- Xóa policy anon quá rộng cũ
DROP POLICY IF EXISTS prescription_dose_logs_pillbox_select ON public.prescription_dose_logs;
DROP POLICY IF EXISTS prescription_dose_logs_pillbox_insert ON public.prescription_dose_logs;
DROP POLICY IF EXISTS prescription_dose_logs_pillbox_update ON public.prescription_dose_logs;
DROP POLICY IF EXISTS patient_home_vitals_pillbox_select ON public.patient_home_vitals;
DROP POLICY IF EXISTS patient_home_vitals_pillbox_insert ON public.patient_home_vitals;

-- Chỉ chủ sở hữu phòng khám (authenticated) được xem/quản lý dữ liệu thuộc cơ sở mình
DROP POLICY IF EXISTS notification_consents_owner_all ON public.notification_consents;
CREATE POLICY notification_consents_owner_all
  ON public.notification_consents
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = notification_consents.clinic_id
        AND c.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = notification_consents.clinic_id
        AND c.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS medication_reminder_schedules_owner_all ON public.medication_reminder_schedules;
CREATE POLICY medication_reminder_schedules_owner_all
  ON public.medication_reminder_schedules
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = medication_reminder_schedules.clinic_id
        AND c.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = medication_reminder_schedules.clinic_id
        AND c.owner_id = auth.uid()
    )
  );

-- Phân quyền: khóa hoàn toàn push_subscriptions với anon/authenticated
REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;

REVOKE SELECT, INSERT, UPDATE, DELETE ON public.prescription_dose_logs FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.patient_home_vitals FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.notification_consents FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.medication_reminder_schedules FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_consents TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.medication_reminder_schedules TO authenticated;
GRANT ALL ON public.notification_consents TO service_role;
GRANT ALL ON public.medication_reminder_schedules TO service_role;
GRANT ALL ON public.prescription_dose_logs TO service_role;
GRANT ALL ON public.patient_home_vitals TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
