-- ============================================================================
-- AegisRx P0 Migration — Chế độ dùng thử an toàn, Rate Limit atomic,
-- và Giao dịch nguyên tử 1-transaction có Idempotency Key
--
-- Tệp: supabase/migrations/20261223_p0_demo_and_atomic_tx.sql
-- Tính chất: CHỈ THÊM (additive), tương thích ngược, an toàn khi chạy lại (idempotent).
--
-- QUAN TRỌNG: Chạy và kiểm thử trên project Supabase thử nghiệm TRƯỚC khi áp dụng
-- lên production. KHÔNG chạy tự động từ script ứng dụng.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. CỜ DỮ LIỆU MẪU (is_demo, demo_expires_at) & IDEMPOTENCY KEY
--    + Trigger khóa cứng không cho người dùng (anon / authenticated) tự sửa
--      is_demo hoặc demo_expires_at.
-- ----------------------------------------------------------------------------
ALTER TABLE public.clinics
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS demo_expires_at timestamptz;

ALTER TABLE public.prescriptions
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS demo_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS cancel_idempotency_key text;

DO $$
BEGIN
  -- Đảm bảo phòng khám thật (is_demo = false) không bao giờ có thời hạn tự xóa
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'clinics_demo_expiry_consistency_check'
      AND conrelid = 'public.clinics'::regclass
  ) THEN
    ALTER TABLE public.clinics
      ADD CONSTRAINT clinics_demo_expiry_consistency_check
      CHECK (is_demo = true OR demo_expires_at IS NULL);
  END IF;

  -- Đảm bảo đơn thuốc thật (is_demo = false) không bao giờ có thời hạn tự xóa
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'prescriptions_demo_expiry_consistency_check'
      AND conrelid = 'public.prescriptions'::regclass
  ) THEN
    ALTER TABLE public.prescriptions
      ADD CONSTRAINT prescriptions_demo_expiry_consistency_check
      CHECK (is_demo = true OR demo_expires_at IS NULL);
  END IF;
END $$;

-- Unique partial index chống trùng lặp khi gửi lại cùng idempotency_key trong cùng phòng khám
CREATE UNIQUE INDEX IF NOT EXISTS idx_prescriptions_clinic_idempotency_key
  ON public.prescriptions (clinic_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Index hỗ trợ dọn dữ liệu mẫu hết hạn (chỉ quét dòng is_demo = true)
CREATE INDEX IF NOT EXISTS idx_clinics_demo_expires
  ON public.clinics (demo_expires_at)
  WHERE is_demo = true;

CREATE INDEX IF NOT EXISTS idx_prescriptions_demo_expires
  ON public.prescriptions (demo_expires_at)
  WHERE is_demo = true;

-- Trigger bảo vệ: người dùng thường tuyệt đối KHÔNG được đặt hoặc thay đổi is_demo / demo_expires_at
CREATE OR REPLACE FUNCTION public.protect_demo_metadata_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role text := coalesce(auth.role(), '');
  v_is_privileged boolean := (
    v_jwt_role = 'service_role'
    OR current_user IN ('postgres', 'supabase_admin', 'service_role')
  );
BEGIN
  IF v_is_privileged THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_demo IS DISTINCT FROM false OR NEW.demo_expires_at IS NOT NULL THEN
      RAISE EXCEPTION 'FORBIDDEN: Chỉ máy chủ mới được phép gán cờ is_demo hoặc demo_expires_at';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.is_demo IS DISTINCT FROM OLD.is_demo
       OR NEW.demo_expires_at IS DISTINCT FROM OLD.demo_expires_at THEN
      RAISE EXCEPTION 'FORBIDDEN: Không được phép tự thay đổi cờ is_demo hoặc demo_expires_at';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_clinics_demo_metadata ON public.clinics;
CREATE TRIGGER trg_protect_clinics_demo_metadata
  BEFORE INSERT OR UPDATE ON public.clinics
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_demo_metadata_columns();

DROP TRIGGER IF EXISTS trg_protect_prescriptions_demo_metadata ON public.prescriptions;
CREATE TRIGGER trg_protect_prescriptions_demo_metadata
  BEFORE INSERT OR UPDATE ON public.prescriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_demo_metadata_columns();

REVOKE ALL ON FUNCTION public.protect_demo_metadata_columns() FROM PUBLIC, anon, authenticated;

-- Khóa quyền ghi ở cấp cột (bổ sung cho trigger) để has_column_privilege(...) trả về false
-- và ngăn role authenticated/anon tự sửa cờ dữ liệu mẫu hoặc khóa idempotency.
DO $$
DECLARE
  v_cols text;
BEGIN
  -- Bảng public.clinics
  REVOKE INSERT, UPDATE ON TABLE public.clinics FROM PUBLIC, anon, authenticated;

  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
  INTO v_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'clinics'
    AND is_generated = 'NEVER'
    AND column_name NOT IN ('is_demo', 'demo_expires_at');

  IF v_cols IS NOT NULL THEN
    EXECUTE format('GRANT INSERT (%s) ON TABLE public.clinics TO authenticated', v_cols);
  END IF;

  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
  INTO v_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'clinics'
    AND is_generated = 'NEVER'
    AND column_name NOT IN ('id', 'owner_id', 'created_at', 'is_demo', 'demo_expires_at');

  IF v_cols IS NOT NULL THEN
    EXECUTE format('GRANT UPDATE (%s) ON TABLE public.clinics TO authenticated', v_cols);
  END IF;

  GRANT ALL ON TABLE public.clinics TO service_role;

  -- Bảng public.prescriptions
  REVOKE INSERT, UPDATE ON TABLE public.prescriptions FROM PUBLIC, anon, authenticated;

  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
  INTO v_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'prescriptions'
    AND is_generated = 'NEVER'
    AND column_name NOT IN ('is_demo', 'demo_expires_at', 'idempotency_key', 'cancel_idempotency_key');

  IF v_cols IS NOT NULL THEN
    EXECUTE format('GRANT INSERT (%s) ON TABLE public.prescriptions TO authenticated', v_cols);
  END IF;

  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
  INTO v_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'prescriptions'
    AND is_generated = 'NEVER'
    AND column_name NOT IN (
      'id',
      'clinic_id',
      'created_at',
      'is_demo',
      'demo_expires_at',
      'idempotency_key',
      'cancel_idempotency_key'
    );

  IF v_cols IS NOT NULL THEN
    EXECUTE format('GRANT UPDATE (%s) ON TABLE public.prescriptions TO authenticated', v_cols);
  END IF;

  GRANT ALL ON TABLE public.prescriptions TO service_role;
END $$;

-- ----------------------------------------------------------------------------
-- 2. BẢNG GIỚI HẠN TẦN SUẤT DÙNG CHUNG (public.api_rate_limits)
--    Bật RLS (không cấp policy cho anon/authenticated) + tăng bộ đếm atomic.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket_key text PRIMARY KEY,
  hit_count integer NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_expires_at
  ON public.api_rate_limits (expires_at);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

-- Khóa hoàn toàn quyền truy cập bảng từ client; chỉ server (service_role) thao tác qua RPC
REVOKE ALL ON TABLE public.api_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.api_rate_limits TO service_role;

-- RPC tăng bộ đếm hoàn toàn atomic bằng 1 câu INSERT ... ON CONFLICT ... DO UPDATE
CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_bucket_key text,
  p_max_hits integer,
  p_window_seconds integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_row public.api_rate_limits%ROWTYPE;
  v_retry_after integer := 0;
BEGIN
  IF p_bucket_key IS NULL OR char_length(btrim(p_bucket_key)) < 3 OR char_length(p_bucket_key) > 256 THEN
    RAISE EXCEPTION 'INVALID_BUCKET_KEY: Khóa giới hạn tần suất không hợp lệ';
  END IF;

  IF p_max_hits IS NULL OR p_max_hits < 1 THEN
    RAISE EXCEPTION 'INVALID_MAX_HITS: Giới hạn phải >= 1';
  END IF;

  IF p_window_seconds IS NULL OR p_window_seconds < 1 OR p_window_seconds > 86400 THEN
    RAISE EXCEPTION 'INVALID_WINDOW: Cửa sổ thời gian phải từ 1 đến 86400 giây';
  END IF;

  INSERT INTO public.api_rate_limits AS rl (
    bucket_key,
    hit_count,
    window_started_at,
    expires_at,
    updated_at
  )
  VALUES (
    btrim(p_bucket_key),
    1,
    v_now,
    v_now + make_interval(secs => p_window_seconds),
    v_now
  )
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    hit_count = CASE
      WHEN rl.expires_at <= v_now THEN 1
      ELSE rl.hit_count + 1
    END,
    window_started_at = CASE
      WHEN rl.expires_at <= v_now THEN v_now
      ELSE rl.window_started_at
    END,
    expires_at = CASE
      WHEN rl.expires_at <= v_now THEN v_now + make_interval(secs => p_window_seconds)
      ELSE rl.expires_at
    END,
    updated_at = v_now
  RETURNING * INTO v_row;

  IF v_row.hit_count > p_max_hits THEN
    v_retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.expires_at - v_now)))::integer);
  END IF;

  RETURN jsonb_build_object(
    'allowed', (v_row.hit_count <= p_max_hits),
    'hit_count', v_row.hit_count,
    'remaining', GREATEST(0, p_max_hits - v_row.hit_count),
    'reset_at', v_row.expires_at,
    'retry_after_seconds', v_retry_after
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_rate_limit(p_bucket_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.api_rate_limits
  WHERE bucket_key = btrim(coalesce(p_bucket_key, ''));
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_rate_limits()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM public.api_rate_limits
  WHERE expires_at < (now() - interval '1 day');
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.reset_rate_limit(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_rate_limit(text) TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_expired_rate_limits() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_rate_limits() TO service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC TẠO & XUẤT ĐƠN NGUYÊN TỬ 1 TRANSACTION (CÓ IDEMPOTENCY KEY)
--    Chỉ server (service_role) được phép gọi. Server tự xác thực phiên & lấy
--    clinic_id từ phiên trước khi gọi RPC.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_and_dispense_prescription_atomic(
  p_clinic_id uuid,
  p_patient_id uuid,
  p_code text,
  p_diagnosis_note text,
  p_safety_status text,
  p_override_reason text,
  p_safety_report jsonb,
  p_schedule_plan jsonb,
  p_counseling_note text,
  p_total_amount numeric,
  p_items jsonb,
  p_idempotency_key text,
  p_doctor_name text,
  p_doctor_specialty text,
  p_doctor_license_number text,
  p_doctor_id uuid DEFAULT NULL,
  p_valid_until_date date DEFAULT NULL,
  p_follow_up_date date DEFAULT NULL,
  p_responsibility_confirmed boolean DEFAULT false,
  p_responsibility_confirmed_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role text := coalesce(auth.role(), '');
  v_idem_key text := btrim(coalesce(p_idempotency_key, ''));
  v_clinic public.clinics%ROWTYPE;
  v_existing public.prescriptions%ROWTYPE;
  v_rx public.prescriptions%ROWTYPE;
  v_item jsonb;
  v_drug_id uuid;
  v_qty integer;
  v_per_take numeric;
  v_per_day integer;
  v_days integer;
  v_unit_price numeric;
  v_is_demo boolean;
  v_demo_expires_at timestamptz;
  v_fefo jsonb;
  v_allocations jsonb := '[]'::jsonb;
  v_existing_allocs jsonb := '[]'::jsonb;
  v_vn_today date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
BEGIN
  -- Chỉ cho phép server (service_role) hoặc role quản trị Postgres thực thi
  IF v_jwt_role <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    RAISE EXCEPTION 'FORBIDDEN: RPC này chỉ dành cho máy chủ (service_role)';
  END IF;

  IF p_clinic_id IS NULL OR p_patient_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: Thiếu clinic_id hoặc patient_id';
  END IF;

  IF p_code IS NULL OR char_length(btrim(p_code)) = 0 THEN
    RAISE EXCEPTION 'INVALID_CODE: Thiếu mã đơn thuốc';
  END IF;

  IF p_doctor_name IS NULL OR char_length(btrim(p_doctor_name)) = 0 THEN
    RAISE EXCEPTION 'INVALID_DOCTOR_NAME: Thiếu họ tên bác sĩ kê đơn';
  END IF;

  IF p_doctor_specialty IS NULL OR char_length(btrim(p_doctor_specialty)) = 0 THEN
    RAISE EXCEPTION 'INVALID_DOCTOR_SPECIALTY: Thiếu chuyên khoa của bác sĩ kê đơn';
  END IF;

  IF p_doctor_license_number IS NULL OR char_length(btrim(p_doctor_license_number)) = 0 THEN
    RAISE EXCEPTION 'INVALID_DOCTOR_LICENSE: Thiếu số chứng chỉ hành nghề của bác sĩ kê đơn';
  END IF;

  IF char_length(v_idem_key) < 8 OR char_length(v_idem_key) > 128 THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY: idempotency_key phải dài từ 8 đến 128 ký tự';
  END IF;

  IF p_safety_status NOT IN ('SAFE', 'WARNING', 'CRITICAL_OVERRIDE') THEN
    RAISE EXCEPTION 'INVALID_SAFETY_STATUS: Trạng thái an toàn không hợp lệ';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 20 THEN
    RAISE EXCEPTION 'INVALID_ITEMS: Danh sách thuốc phải từ 1 đến 20 mục';
  END IF;

  -- Khóa giao dịch theo (clinic_id, idempotency_key) để 2 request đến cùng lúc
  -- được tuần tự hóa hoàn toàn — request thứ 2 chắc chắn thấy đơn của request thứ 1.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('create_rx:' || p_clinic_id::text || ':' || v_idem_key, 0)
  );

  -- Nếu đã tồn tại đơn với cùng idempotency_key -> trả lại đúng đơn cũ
  SELECT *
  INTO v_existing
  FROM public.prescriptions
  WHERE clinic_id = p_clinic_id
    AND idempotency_key = v_idem_key
  LIMIT 1;

  IF FOUND THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'drug_id', pi.drug_id,
          'brand_name', d.brand_name,
          'quantity', pi.quantity,
          'batches', COALESCE(pi.allocated_batches, '[]'::jsonb)
        )
        ORDER BY pi.id
      ),
      '[]'::jsonb
    )
    INTO v_existing_allocs
    FROM public.prescription_items pi
    LEFT JOIN public.drugs d ON d.id = pi.drug_id
    WHERE pi.prescription_id = v_existing.id;

    RETURN jsonb_build_object(
      'idempotent_replay', true,
      'prescription', to_jsonb(v_existing) - 'doctor_pass_pin_hash',
      'allocations', v_existing_allocs
    );
  END IF;

  -- Xác minh phòng khám & bệnh nhân thuộc đúng phòng khám đó
  SELECT *
  INTO v_clinic
  FROM public.clinics
  WHERE id = p_clinic_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Không tìm thấy phòng khám';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.patients pt
    WHERE pt.id = p_patient_id
      AND pt.clinic_id = p_clinic_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: Bệnh nhân không thuộc phòng khám hiện tại';
  END IF;

  -- Cờ dữ liệu mẫu & hạn tự xóa chỉ lấy từ phòng khám, không cho tham số ghi đè
  v_is_demo := COALESCE(v_clinic.is_demo, false);
  v_demo_expires_at := CASE
    WHEN v_is_demo THEN v_clinic.demo_expires_at
    ELSE NULL
  END;

  -- Bước 1 trong cùng transaction: tạo đơn ở trạng thái DRAFT
  INSERT INTO public.prescriptions (
    clinic_id,
    patient_id,
    code,
    diagnosis_note,
    status,
    safety_status,
    override_reason,
    safety_report,
    schedule_plan,
    counseling_note,
    total_amount,
    idempotency_key,
    doctor_id,
    doctor_name,
    doctor_specialty,
    doctor_license_number,
    valid_until_date,
    follow_up_date,
    responsibility_confirmed,
    responsibility_confirmed_at,
    is_demo,
    demo_expires_at
  )
  VALUES (
    p_clinic_id,
    p_patient_id,
    btrim(p_code),
    coalesce(btrim(p_diagnosis_note), ''),
    'DRAFT',
    p_safety_status,
    NULLIF(btrim(coalesce(p_override_reason, '')), ''),
    p_safety_report,
    COALESCE(p_schedule_plan, '[]'::jsonb),
    coalesce(p_counseling_note, ''),
    ROUND(COALESCE(p_total_amount, 0)),
    v_idem_key,
    p_doctor_id,
    btrim(p_doctor_name),
    btrim(p_doctor_specialty),
    btrim(p_doctor_license_number),
    COALESCE(p_valid_until_date, v_vn_today + 5),
    p_follow_up_date,
    COALESCE(p_responsibility_confirmed, false),
    p_responsibility_confirmed_at,
    v_is_demo,
    v_demo_expires_at
  )
  RETURNING * INTO v_rx;

  -- Bước 2 trong cùng transaction: tạo toàn bộ dòng thuốc
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_drug_id := (v_item->>'drug_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_per_take := (v_item->>'dose_units_per_take')::numeric;
    v_per_day := (v_item->>'doses_per_day')::integer;
    v_days := (v_item->>'days_supply')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric;

    IF v_qty IS NULL OR v_qty < 1 THEN
      RAISE EXCEPTION 'INVALID_ITEM_QUANTITY: Số lượng thuốc phải >= 1';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.drugs d
      WHERE d.id = v_drug_id
        AND (d.is_global = true OR d.clinic_id = p_clinic_id)
    ) THEN
      RAISE EXCEPTION 'INVALID_DRUG: Thuốc không thuộc danh mục hợp lệ của phòng khám';
    END IF;

    INSERT INTO public.prescription_items (
      prescription_id,
      drug_id,
      quantity,
      dose_units_per_take,
      doses_per_day,
      days_supply,
      unit_price
    )
    VALUES (
      v_rx.id,
      v_drug_id,
      v_qty,
      v_per_take,
      v_per_day,
      v_days,
      v_unit_price
    );
  END LOOP;

  -- Bước 3 trong cùng transaction: gọi RPC FEFO sẵn có (khóa lô FOR UPDATE, bỏ lô hết hạn).
  -- Nếu thiếu tồn kho hợp lệ -> exception -> rollback TOÀN BỘ đơn & dòng thuốc.
  v_fefo := public.dispense_prescription_fefo(v_rx.id, p_clinic_id);
  v_allocations := COALESCE(v_fefo->'allocations', '[]'::jsonb);

  -- Đọc lại đơn sau khi dispense_prescription_fefo đã chuyển status = 'DISPENSED'
  SELECT *
  INTO v_rx
  FROM public.prescriptions
  WHERE id = v_rx.id
    AND clinic_id = p_clinic_id;

  RETURN jsonb_build_object(
    'idempotent_replay', false,
    'prescription', to_jsonb(v_rx) - 'doctor_pass_pin_hash',
    'allocations', v_allocations
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_and_dispense_prescription_atomic(
  uuid, uuid, text, text, text, text, jsonb, jsonb, text, numeric, jsonb, text,
  text, text, text, uuid, date, date, boolean, timestamptz
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_and_dispense_prescription_atomic(
  uuid, uuid, text, text, text, text, jsonb, jsonb, text, numeric, jsonb, text,
  text, text, text, uuid, date, date, boolean, timestamptz
) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. THÊM RPC MỚI cancel_prescription_restore_stock_v2 (THÊM p_idempotency_key
--    + SIẾT QUYỀN EXECUTE CHỈ CHO service_role).
--    Giữ nguyên hàm cũ cancel_prescription_restore_stock(uuid, uuid, text, text)
--    để không làm gián đoạn bản đang chạy; việc thu quyền hàm cũ nằm ở
--    migration thứ hai: 20261223_p0_post_deploy_revoke_old_cancel.sql
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_prescription_restore_stock_v2(
  p_prescription_id uuid,
  p_clinic_id uuid,
  p_cancel_reason text,
  p_cancelled_by text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role text := coalesce(auth.role(), '');
  v_idem_key text := NULLIF(btrim(coalesce(p_idempotency_key, '')), '');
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
  -- Chỉ cho phép server (service_role) hoặc role quản trị Postgres thực thi.
  -- Server tự xác thực phiên đăng nhập và truyền clinic_id từ phiên.
  IF v_jwt_role <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    RAISE EXCEPTION 'FORBIDDEN: RPC này chỉ dành cho máy chủ (service_role)';
  END IF;

  IF p_cancel_reason IS NULL OR char_length(btrim(p_cancel_reason)) < 3 THEN
    RAISE EXCEPTION 'INVALID_REASON: Vui lòng nhập lý do hủy đơn hợp lệ';
  END IF;

  -- Khóa dòng đơn thuốc để tuần tự hóa 2 request hủy đến cùng lúc
  SELECT *
  INTO v_rx
  FROM public.prescriptions
  WHERE id = p_prescription_id
    AND clinic_id = p_clinic_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Không tìm thấy đơn thuốc thuộc phòng khám';
  END IF;

  -- Nếu đơn đã hủy trước đó: cùng idempotency_key -> trả lại kết quả cũ, KHÔNG hoàn kho lần 2
  IF v_rx.status = 'CANCELLED' THEN
    IF v_idem_key IS NOT NULL AND v_rx.cancel_idempotency_key = v_idem_key THEN
      RETURN jsonb_build_object(
        'idempotent_replay', true,
        'prescription_id', v_rx.id,
        'status', 'CANCELLED',
        'cancelled_at', v_rx.cancelled_at,
        'restored_batches', COALESCE(v_rx.restored_batches, '[]'::jsonb)
      );
    END IF;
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
      cancel_idempotency_key = v_idem_key,
      restored_batches = v_restored,
      safety_report = v_next_safety_report
  WHERE id = v_rx.id
    AND clinic_id = p_clinic_id;

  RETURN jsonb_build_object(
    'idempotent_replay', false,
    'prescription_id', v_rx.id,
    'status', 'CANCELLED',
    'cancelled_at', v_cancelled_at,
    'restored_batches', v_restored
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_prescription_restore_stock_v2(uuid, uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_prescription_restore_stock_v2(uuid, uuid, text, text, text)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
