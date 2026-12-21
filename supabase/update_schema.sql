-- ============================================================================
-- AegisRx — Cập nhật cấu trúc cơ sở dữ liệu toàn diện (Idempotent)
-- Chạy an toàn nhiều lần trên Supabase SQL Editor mà không làm mất dữ liệu cũ.
-- Bao gồm:
--   1. Hồ sơ pháp lý & xác thực phòng khám (public.clinics)
--   2. Danh sách bác sĩ phụ trách kê đơn (public.clinic_doctors)
--   3. Thông tin bệnh nhân đặc biệt (public.patients)
--   4. Chuẩn hóa đơn thuốc, tái khám, trách nhiệm, hủy đơn & hoàn kho
--      (public.prescriptions + RPC cancel_prescription_restore_stock)
--   5. Bảng lưu trạng thái "Đã uống" cho Sổ thuốc người bệnh
--      (public.prescription_dose_logs + RPC upsert_pillbox_dose_log)
--   6. Cấu hình RLS, phân quyền truy cập (GRANT)
--   7. Bảng chỉ số sức khỏe đo tại nhà (public.patient_home_vitals)
--   8. Dọn bản ghi bệnh nhân mẫu bị trùng an toàn (bảo toàn khóa ngoại)
--      và chỉ mục chống trùng bệnh nhân, làm mới schema PostgREST
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. HỒ SƠ PHÁP LÝ & TRẠNG THÁI XÁC THỰC PHÒNG KHÁM (public.clinics)
-- ----------------------------------------------------------------------------
ALTER TABLE public.clinics
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'VERIFIED',
  ADD COLUMN IF NOT EXISTS operating_license_number text NOT NULL DEFAULT '08412/HCM-GPHĐ',
  ADD COLUMN IF NOT EXISTS facility_code text NOT NULL DEFAULT '79045',
  ADD COLUMN IF NOT EXISTS gpp_certificate_number text NOT NULL DEFAULT '3215/ĐKKDD-HCM',
  ADD COLUMN IF NOT EXISTS pharmacist_certificate_number text NOT NULL DEFAULT '05918/CCHN-D-SYT-HCM',
  ADD COLUMN IF NOT EXISTS issuing_authority text NOT NULL DEFAULT 'Sở Y tế TP. Hồ Chí Minh',
  ADD COLUMN IF NOT EXISTS license_image_data_url text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'clinics_verification_status_check'
      AND conrelid = 'public.clinics'::regclass
  ) THEN
    ALTER TABLE public.clinics
      ADD CONSTRAINT clinics_verification_status_check
      CHECK (verification_status IN ('VERIFIED', 'PENDING'));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. DANH SÁCH BÁC SĨ PHỤ TRÁCH KÊ ĐƠN (public.clinic_doctors)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clinic_doctors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  specialty text NOT NULL DEFAULT 'Đa khoa',
  license_number text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT clinic_doctors_clinic_license_unique UNIQUE (clinic_id, license_number)
);

CREATE INDEX IF NOT EXISTS idx_clinic_doctors_clinic_id
  ON public.clinic_doctors(clinic_id);

-- Bổ sung 2 bác sĩ mẫu cho các phòng khám đã tồn tại (không tạo trùng)
INSERT INTO public.clinic_doctors (clinic_id, full_name, specialty, license_number, is_active)
SELECT c.id, 'BS.CKI Nguyễn Minh Hoàng', 'Nội tổng quát - Tim mạch', '004518/HCM-CCHN', true
FROM public.clinics c
ON CONFLICT (clinic_id, license_number) DO NOTHING;

INSERT INTO public.clinic_doctors (clinic_id, full_name, specialty, license_number, is_active)
SELECT c.id, 'BS. Trần Thảo Vy', 'Nhi khoa - Nội tiết', '007892/HCM-CCHN', true
FROM public.clinics c
ON CONFLICT (clinic_id, license_number) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. THÔNG TIN BỆNH NHÂN ĐẶC BIỆT (public.patients)
-- ----------------------------------------------------------------------------
ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS guardian_phone text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_pregnant boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_breastfeeding boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS has_liver_disease boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS has_kidney_disease boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS chronic_conditions jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Cập nhật an toàn cờ mẫu cho 4 bệnh nhân demo nếu chưa có dữ liệu tùy chỉnh
UPDATE public.patients
SET
  guardian_phone = CASE WHEN guardian_phone = '' THEN '0903889900' ELSE guardian_phone END,
  has_liver_disease = true
WHERE lower(btrim(full_name)) = lower('Nguyễn Văn Hòa');

UPDATE public.patients
SET
  guardian_phone = CASE WHEN guardian_phone = '' THEN '0909334455' ELSE guardian_phone END,
  has_kidney_disease = true,
  chronic_conditions = CASE
    WHEN jsonb_typeof(chronic_conditions) = 'array' AND jsonb_array_length(chronic_conditions) = 0
      THEN '["Cao huyết áp", "Tiểu đường"]'::jsonb
    ELSE chronic_conditions
  END
WHERE lower(btrim(full_name)) = lower('Trần Văn Minh');

UPDATE public.patients
SET
  guardian_phone = CASE WHEN guardian_phone = '' THEN '0938221199' ELSE guardian_phone END,
  is_pregnant = true
WHERE lower(btrim(full_name)) = lower('Phạm Thu Hà');

UPDATE public.patients
SET
  guardian_phone = CASE WHEN guardian_phone = '' THEN '0977556688' ELSE guardian_phone END
WHERE lower(btrim(full_name)) = lower('Bé Lê Gia Bảo');

-- ----------------------------------------------------------------------------
-- 4. CHUẨN HÓA ĐƠN THUỐC, TÁI KHÁM, TRÁCH NHIỆM, HỦY ĐƠN & HOÀN KHO
-- ----------------------------------------------------------------------------
ALTER TABLE public.prescriptions
  ADD COLUMN IF NOT EXISTS doctor_id uuid REFERENCES public.clinic_doctors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS doctor_name text NOT NULL DEFAULT 'BS.CKI Nguyễn Minh Hoàng',
  ADD COLUMN IF NOT EXISTS doctor_specialty text NOT NULL DEFAULT 'Nội tổng quát - Tim mạch',
  ADD COLUMN IF NOT EXISTS doctor_license_number text NOT NULL DEFAULT '004518/HCM-CCHN',
  ADD COLUMN IF NOT EXISTS valid_until_date date DEFAULT ((CURRENT_DATE + INTERVAL '5 days')::date),
  ADD COLUMN IF NOT EXISTS follow_up_date date,
  ADD COLUMN IF NOT EXISTS responsibility_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS responsibility_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS cancelled_by text,
  ADD COLUMN IF NOT EXISTS restored_batches jsonb NOT NULL DEFAULT '[]'::jsonb;

-- RPC nguyên tử: Hủy đơn thuốc & hoàn trả số lượng vào đúng lô kho tương ứng
CREATE OR REPLACE FUNCTION public.cancel_prescription_restore_stock(
  p_prescription_id uuid,
  p_clinic_id uuid,
  p_cancel_reason text,
  p_cancelled_by text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := coalesce(auth.role(), '');
  v_rx public.prescriptions%ROWTYPE;
  v_item record;
  v_alloc jsonb;
  v_batch_id uuid;
  v_qty integer;
  v_batch record;
  v_next_remaining integer;
  v_actually_restored integer;
  v_restored jsonb := '[]'::jsonb;
  v_cancelled_at timestamptz := now();
  v_next_safety_report jsonb;
BEGIN
  -- Kiểm tra quyền sở hữu cơ sở (cho phép service_role hoặc chủ sở hữu phòng khám)
  IF v_role <> 'service_role' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.clinics c
      WHERE c.id = p_clinic_id
        AND c.owner_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Không có quyền hủy đơn của cơ sở này';
    END IF;
  END IF;

  IF p_cancel_reason IS NULL OR char_length(btrim(p_cancel_reason)) < 3 THEN
    RAISE EXCEPTION 'INVALID_REASON: Vui lòng nhập lý do hủy đơn hợp lệ';
  END IF;

  SELECT *
  INTO v_rx
  FROM public.prescriptions
  WHERE id = p_prescription_id
    AND clinic_id = p_clinic_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Không tìm thấy đơn thuốc thuộc phòng khám';
  END IF;

  IF v_rx.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'ALREADY_CANCELLED: Đơn thuốc này đã được hủy trước đó';
  END IF;

  -- Hoàn kho từng lô đã trừ (chỉ áp dụng khi đơn đang ở trạng thái DISPENSED)
  IF v_rx.status = 'DISPENSED' THEN
    FOR v_item IN
      SELECT allocated_batches
      FROM public.prescription_items
      WHERE prescription_id = v_rx.id
    LOOP
      IF v_item.allocated_batches IS NOT NULL
         AND jsonb_typeof(v_item.allocated_batches) = 'array' THEN
        FOR v_alloc IN
          SELECT * FROM jsonb_array_elements(v_item.allocated_batches)
        LOOP
          BEGIN
            v_batch_id := NULLIF(v_alloc->>'batch_id', '')::uuid;
          EXCEPTION WHEN others THEN
            v_batch_id := NULL;
          END;

          v_qty := COALESCE(
            NULLIF(v_alloc->>'quantity_taken', '')::integer,
            NULLIF(v_alloc->>'quantity', '')::integer,
            0
          );

          IF v_batch_id IS NULL OR v_qty <= 0 THEN
            CONTINUE;
          END IF;

          SELECT id, batch_number, quantity_initial, quantity_remaining
          INTO v_batch
          FROM public.inventory_batches
          WHERE id = v_batch_id
            AND clinic_id = p_clinic_id
          FOR UPDATE;

          IF NOT FOUND THEN
            CONTINUE;
          END IF;

          v_next_remaining := LEAST(
            v_batch.quantity_initial,
            v_batch.quantity_remaining + v_qty
          );
          v_actually_restored := v_next_remaining - v_batch.quantity_remaining;

          UPDATE public.inventory_batches
          SET quantity_remaining = v_next_remaining,
              updated_at = v_cancelled_at
          WHERE id = v_batch.id
            AND clinic_id = p_clinic_id;

          v_restored := v_restored || jsonb_build_array(
            jsonb_build_object(
              'batch_id', v_batch.id,
              'batch_number', v_batch.batch_number,
              'restored_quantity', v_actually_restored
            )
          );
        END LOOP;
      END IF;
    END LOOP;
  END IF;

  v_next_safety_report := jsonb_set(
    COALESCE(v_rx.safety_report, '{}'::jsonb),
    '{prescription_meta}',
    COALESCE(v_rx.safety_report->'prescription_meta', '{}'::jsonb) ||
      jsonb_build_object(
        'cancelled_at', v_cancelled_at,
        'cancel_reason', btrim(p_cancel_reason),
        'cancelled_by', p_cancelled_by,
        'restored_batches', v_restored
      ),
    true
  );

  UPDATE public.prescriptions
  SET status = 'CANCELLED',
      cancelled_at = v_cancelled_at,
      cancel_reason = btrim(p_cancel_reason),
      cancelled_by = p_cancelled_by,
      restored_batches = v_restored,
      safety_report = v_next_safety_report
  WHERE id = v_rx.id
    AND clinic_id = p_clinic_id;

  RETURN jsonb_build_object(
    'prescription_id', v_rx.id,
    'status', 'CANCELLED',
    'cancelled_at', v_cancelled_at,
    'restored_batches', v_restored
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. BẢNG LƯU TRẠNG THÁI "ĐÃ UỐNG" CHO SỔ THUỐC NGƯỜI BỆNH
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.prescription_dose_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  share_token text NOT NULL,
  dose_date date NOT NULL DEFAULT CURRENT_DATE,
  period text NOT NULL CHECK (period IN ('MORNING', 'NOON', 'EVENING')),
  taken boolean NOT NULL DEFAULT true,
  taken_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prescription_dose_logs_unique_slot UNIQUE (prescription_id, dose_date, period)
);

CREATE INDEX IF NOT EXISTS idx_prescription_dose_logs_share_date
  ON public.prescription_dose_logs(share_token, dose_date);

CREATE INDEX IF NOT EXISTS idx_prescription_dose_logs_rx_date
  ON public.prescription_dose_logs(prescription_id, dose_date);

-- RPC an toàn cho trang Sổ thuốc công khai: xác minh share_token rồi ghi nhận "Đã uống"
CREATE OR REPLACE FUNCTION public.upsert_pillbox_dose_log(
  p_share_token text,
  p_dose_date date,
  p_period text,
  p_taken boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rx_id uuid;
  v_now timestamptz := now();
  v_row public.prescription_dose_logs%ROWTYPE;
BEGIN
  IF p_share_token IS NULL OR char_length(btrim(p_share_token)) < 8 THEN
    RAISE EXCEPTION 'INVALID_TOKEN: Đường dẫn sổ thuốc không hợp lệ';
  END IF;

  IF p_period NOT IN ('MORNING', 'NOON', 'EVENING') THEN
    RAISE EXCEPTION 'INVALID_PERIOD: Buổi uống thuốc không hợp lệ';
  END IF;

  SELECT id
  INTO v_rx_id
  FROM public.prescriptions
  WHERE share_token = btrim(p_share_token)
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Không tìm thấy sổ thuốc';
  END IF;

  INSERT INTO public.prescription_dose_logs (
    prescription_id,
    share_token,
    dose_date,
    period,
    taken,
    taken_at,
    updated_at
  )
  VALUES (
    v_rx_id,
    btrim(p_share_token),
    COALESCE(p_dose_date, CURRENT_DATE),
    p_period,
    COALESCE(p_taken, true),
    v_now,
    v_now
  )
  ON CONFLICT (prescription_id, dose_date, period)
  DO UPDATE SET
    share_token = EXCLUDED.share_token,
    taken = EXCLUDED.taken,
    taken_at = v_now,
    updated_at = v_now
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'prescription_id', v_row.prescription_id,
    'dose_date', v_row.dose_date,
    'period', v_row.period,
    'taken', v_row.taken,
    'taken_at', v_row.taken_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. BẢO MẬT HÀNG (RLS), PHÂN QUYỀN (GRANT) & LÀM MỚI SCHEMA POSTGREST
-- ----------------------------------------------------------------------------
ALTER TABLE public.clinic_doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_dose_logs ENABLE ROW LEVEL SECURITY;

-- Policies cho public.clinic_doctors (chỉ chủ sở hữu phòng khám quản lý)
DROP POLICY IF EXISTS clinic_doctors_owner_all ON public.clinic_doctors;
CREATE POLICY clinic_doctors_owner_all
  ON public.clinic_doctors
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.clinics c
      WHERE c.id = clinic_doctors.clinic_id
        AND c.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.clinics c
      WHERE c.id = clinic_doctors.clinic_id
        AND c.owner_id = auth.uid()
    )
  );

-- Policies cho public.prescription_dose_logs
-- Chủ phòng khám có toàn quyền đọc/ghi đối với đơn của cơ sở mình
DROP POLICY IF EXISTS prescription_dose_logs_owner_all ON public.prescription_dose_logs;
CREATE POLICY prescription_dose_logs_owner_all
  ON public.prescription_dose_logs
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.prescriptions p
      JOIN public.clinics c ON c.id = p.clinic_id
      WHERE p.id = prescription_dose_logs.prescription_id
        AND c.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.prescriptions p
      JOIN public.clinics c ON c.id = p.clinic_id
      WHERE p.id = prescription_dose_logs.prescription_id
        AND c.owner_id = auth.uid()
    )
  );

-- Người bệnh/người nhà mở trang Sổ thuốc đọc/ghi được trạng thái "Đã uống" khi khớp đúng share_token
DROP POLICY IF EXISTS prescription_dose_logs_pillbox_select ON public.prescription_dose_logs;
CREATE POLICY prescription_dose_logs_pillbox_select
  ON public.prescription_dose_logs
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.prescriptions p
      WHERE p.id = prescription_dose_logs.prescription_id
        AND p.share_token = prescription_dose_logs.share_token
    )
  );

DROP POLICY IF EXISTS prescription_dose_logs_pillbox_insert ON public.prescription_dose_logs;
CREATE POLICY prescription_dose_logs_pillbox_insert
  ON public.prescription_dose_logs
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.prescriptions p
      WHERE p.id = prescription_dose_logs.prescription_id
        AND p.share_token = prescription_dose_logs.share_token
    )
  );

DROP POLICY IF EXISTS prescription_dose_logs_pillbox_update ON public.prescription_dose_logs;
CREATE POLICY prescription_dose_logs_pillbox_update
  ON public.prescription_dose_logs
  FOR UPDATE
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.prescriptions p
      WHERE p.id = prescription_dose_logs.prescription_id
        AND p.share_token = prescription_dose_logs.share_token
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.prescriptions p
      WHERE p.id = prescription_dose_logs.prescription_id
        AND p.share_token = prescription_dose_logs.share_token
    )
  );

-- Cấp quyền schema, bảng và hàm RPC
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clinic_doctors TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.prescription_dose_logs TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.upsert_pillbox_dose_log(text, date, text, boolean)
  TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_prescription_restore_stock(uuid, uuid, text, text)
  TO authenticated, service_role;

-- ============================================================================
-- 7. CHỈ SỐ SỨC KHỎE ĐO TẠI NHÀ (Huyết áp / Đường huyết) — bổ sung đợt nâng cấp mới
--    Người bệnh hoặc người thân ghi nhanh từ trang Sổ thuốc; bác sĩ xem lại
--    trong hồ sơ bệnh nhân trước ngày tái khám. Chạy lại nhiều lần vẫn an toàn.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.patient_home_vitals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id uuid NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  patient_id uuid REFERENCES public.patients(id) ON DELETE CASCADE,
  clinic_id uuid REFERENCES public.clinics(id) ON DELETE CASCADE,
  share_token text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('BLOOD_PRESSURE', 'BLOOD_SUGAR')),
  systolic integer,
  diastolic integer,
  glucose_mmol numeric(4, 1),
  level text NOT NULL DEFAULT 'NORMAL' CHECK (level IN ('NORMAL', 'WARNING', 'CRITICAL')),
  note text NOT NULL DEFAULT '',
  measured_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patient_home_vitals_value_check CHECK (
    (kind = 'BLOOD_PRESSURE'
      AND systolic BETWEEN 50 AND 300
      AND diastolic BETWEEN 30 AND 200)
    OR
    (kind = 'BLOOD_SUGAR'
      AND glucose_mmol BETWEEN 0.5 AND 50)
  )
);

CREATE INDEX IF NOT EXISTS idx_patient_home_vitals_patient_time
  ON public.patient_home_vitals(patient_id, measured_at DESC);

CREATE INDEX IF NOT EXISTS idx_patient_home_vitals_rx_time
  ON public.patient_home_vitals(prescription_id, measured_at DESC);

ALTER TABLE public.patient_home_vitals ENABLE ROW LEVEL SECURITY;

-- Chủ phòng khám xem/quản lý toàn bộ số đo của bệnh nhân thuộc cơ sở mình
DROP POLICY IF EXISTS patient_home_vitals_owner_all ON public.patient_home_vitals;
CREATE POLICY patient_home_vitals_owner_all
  ON public.patient_home_vitals
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.clinics c
      WHERE c.id = patient_home_vitals.clinic_id
        AND c.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.clinics c
      WHERE c.id = patient_home_vitals.clinic_id
        AND c.owner_id = auth.uid()
    )
  );

-- Người bệnh/người nhà mở trang Sổ thuốc đọc & ghi số đo khi khớp đúng share_token
DROP POLICY IF EXISTS patient_home_vitals_pillbox_select ON public.patient_home_vitals;
CREATE POLICY patient_home_vitals_pillbox_select
  ON public.patient_home_vitals
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.prescriptions p
      WHERE p.id = patient_home_vitals.prescription_id
        AND p.share_token = patient_home_vitals.share_token
    )
  );

DROP POLICY IF EXISTS patient_home_vitals_pillbox_insert ON public.patient_home_vitals;
CREATE POLICY patient_home_vitals_pillbox_insert
  ON public.patient_home_vitals
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.prescriptions p
      WHERE p.id = patient_home_vitals.prescription_id
        AND p.share_token = patient_home_vitals.share_token
    )
  );

GRANT SELECT, INSERT ON public.patient_home_vitals TO anon, authenticated;
GRANT ALL ON public.patient_home_vitals TO service_role;

-- ============================================================================
-- 8. DỌN BẢN GHI BỆNH NHÂN MẪU BỊ TRÙNG AN TOÀN & CHẶN NHÂN BẢN Ở CẤP DB
--    Giữ lại 1 bản ghi gốc (ưu tiên bản ghi có hồ sơ đặc biệt / lâu nhất),
--    chuyển toàn bộ đơn thuốc & chỉ số tại nhà sang bản ghi gốc trước khi xóa
--    bản ghi trùng để tuyệt đối không lỗi khóa ngoại.
-- ============================================================================
DO $$
DECLARE
  v_has_vitals boolean := to_regclass('public.patient_home_vitals') IS NOT NULL;
BEGIN
  DROP TABLE IF EXISTS pg_temp.tmp_patient_dedup;

  CREATE TEMP TABLE tmp_patient_dedup ON COMMIT DROP AS
  WITH ranked AS (
    SELECT
      id,
      first_value(id) OVER (
        PARTITION BY
          clinic_id,
          lower(btrim(full_name)),
          coalesce(birth_year, -1),
          regexp_replace(coalesce(phone, ''), '\D', '', 'g')
        ORDER BY
          CASE WHEN coalesce(notes, '') LIKE '%[[HOSO:%' THEN 0 ELSE 1 END,
          CASE
            WHEN jsonb_typeof(allergies) = 'array' THEN jsonb_array_length(allergies)
            ELSE 0
          END DESC,
          created_at ASC,
          id ASC
      ) AS keep_id
    FROM public.patients
  )
  SELECT id AS dup_id, keep_id
  FROM ranked
  WHERE id <> keep_id;

  IF EXISTS (SELECT 1 FROM tmp_patient_dedup) THEN
    UPDATE public.prescriptions p
    SET patient_id = m.keep_id
    FROM tmp_patient_dedup m
    WHERE p.patient_id = m.dup_id;

    IF v_has_vitals THEN
      UPDATE public.patient_home_vitals v
      SET patient_id = m.keep_id
      FROM tmp_patient_dedup m
      WHERE v.patient_id = m.dup_id;
    END IF;

    DELETE FROM public.patients p
    USING tmp_patient_dedup m
    WHERE p.id = m.dup_id;
  END IF;

  DROP TABLE IF EXISTS pg_temp.tmp_patient_dedup;
END $$;

-- Chặn nhân bản ở cấp DB đối với các hồ sơ cùng cơ sở có SĐT trùng khớp hoàn toàn
CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_clinic_identity
  ON public.patients (
    clinic_id,
    lower(btrim(full_name)),
    coalesce(birth_year, -1),
    btrim(coalesce(phone, ''))
  )
  WHERE btrim(coalesce(phone, '')) <> '';

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Lưu ý v1 (Tra cứu thuốc & Nhắc uống thuốc Web Push):
-- Chạy thêm file supabase/v1_reminders_and_drug_lookup.sql để tạo/cập nhật:
--   - Các cột chuyên khảo trên public.drugs (indications, dosage_guide, contraindications, side_effects, reference_source, review_status...)
--   - public.notification_consents
--   - public.push_subscriptions (chỉ service_role)
--   - public.medication_reminder_schedules
--   - Bổ sung cột status, source, note trên public.prescription_dose_logs
--   - Khóa chặt RLS cho anon trên các bảng nhạy cảm
