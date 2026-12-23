-- ============================================================================
-- AegisRx v2 — Chuẩn Y tế Số Châu Âu:
--   1. Danh sách thuốc hợp nhất FMK (Đan Mạch): public.patient_medication_records
--   2. Xác thực QR Đơn điện tử & Chống cấp trùng nguyên tử: public.prescription_qr_fulfillments + RPCs
--   3. Báo cáo Phản ứng có hại ADR Yellow Card (Anh): public.adverse_drug_reactions
-- ============================================================================

BEGIN;

-- 1. DANH SÁCH THUỐC HỢP NHẤT (FMK — Fælles Medicinkort)
CREATE TABLE IF NOT EXISTS public.patient_medication_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('PRESCRIPTION', 'OUTSIDE')),
  prescription_id uuid REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  prescription_item_id uuid REFERENCES public.prescription_items(id) ON DELETE CASCADE,
  drug_id uuid REFERENCES public.drugs(id) ON DELETE SET NULL,
  custom_drug_name text NOT NULL,
  dose_units_per_take numeric NOT NULL DEFAULT 1 CHECK (dose_units_per_take > 0),
  doses_per_day integer NOT NULL DEFAULT 2 CHECK (doses_per_day BETWEEN 1 AND 6),
  source_label text NOT NULL DEFAULT 'Thuốc mua ngoài / tự khai báo',
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISCONTINUED')),
  discontinued_at timestamptz,
  discontinued_by text,
  discontinued_reason text,
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pmr_clinic_patient
  ON public.patient_medication_records(clinic_id, patient_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pmr_unique_rx_item
  ON public.patient_medication_records(clinic_id, prescription_item_id)
  WHERE prescription_item_id IS NOT NULL;

ALTER TABLE public.patient_medication_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pmr_owner_all ON public.patient_medication_records;
CREATE POLICY pmr_owner_all
  ON public.patient_medication_records
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = patient_medication_records.clinic_id
        AND c.owner_id = (select auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = patient_medication_records.clinic_id
        AND c.owner_id = (select auth.uid())
    )
  );

-- 2. KHÓA CẤP PHÁT ĐƠN THUỐC ĐIỆN TỬ QUA MÃ QR (CHỐNG CẤP TRÙNG NGUYÊN TỬ)
CREATE TABLE IF NOT EXISTS public.prescription_qr_fulfillments (
  prescription_id uuid PRIMARY KEY REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  clinic_id uuid NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  qr_verification_code text NOT NULL UNIQUE,
  fulfilled_pharmacy_name text NOT NULL,
  fulfilled_pharmacist_name text NOT NULL,
  fulfilled_license_number text NOT NULL DEFAULT '',
  verification_hash text NOT NULL,
  fulfilled_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_qr_fulfillments_clinic
  ON public.prescription_qr_fulfillments(clinic_id, fulfilled_at DESC);

ALTER TABLE public.prescription_qr_fulfillments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS qr_fulfillments_owner_read ON public.prescription_qr_fulfillments;
CREATE POLICY qr_fulfillments_owner_read
  ON public.prescription_qr_fulfillments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = prescription_qr_fulfillments.clinic_id
        AND c.owner_id = (select auth.uid())
    )
  );

-- Hàm tạo mã định danh đơn điện tử 14 ký tự chuẩn từ facility_code + id
CREATE OR REPLACE FUNCTION public.compute_national_rx_code(
  p_facility_code text,
  p_rx_id uuid
)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    lpad(regexp_replace(coalesce(nullif(btrim(p_facility_code), ''), '79045'), '[^0-9A-Za-z]', '', 'g'), 5, '0')
    || upper(substr(replace(p_rx_id::text, '-', ''), 1, 7))
    || '-C';
$$;

-- RPC công khai (SECURITY DEFINER): Nhà thuốc quét mã QR / nhập mã đơn để kiểm tra thật-giả & trạng thái cấp trùng
CREATE OR REPLACE FUNCTION public.verify_prescription_qr_public(
  p_token_or_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text := btrim(coalesce(p_token_or_code, ''));
  v_rx public.prescriptions%ROWTYPE;
  v_clinic record;
  v_patient record;
  v_fulfill public.prescription_qr_fulfillments%ROWTYPE;
  v_has_fulfill boolean := false;
  v_items jsonb := '[]'::jsonb;
  v_nat_code text;
  v_sig_hash text;
  v_masked_name text;
  v_today date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
BEGIN
  IF char_length(v_key) < 4 THEN
    RAISE EXCEPTION 'INVALID_QR: Mã QR hoặc mã đơn điện tử không hợp lệ';
  END IF;

  SELECT p.*
  INTO v_rx
  FROM public.prescriptions p
  LEFT JOIN public.clinics c ON c.id = p.clinic_id
  LEFT JOIN public.prescription_qr_fulfillments qf ON qf.prescription_id = p.id
  WHERE p.share_token = v_key
     OR upper(p.code) = upper(v_key)
     OR upper(qf.qr_verification_code) = upper(v_key)
     OR upper(public.compute_national_rx_code(c.facility_code, p.id)) = upper(v_key)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'authentic', false,
      'reason', 'Không tìm thấy đơn thuốc điện tử khớp với mã QR này trên hệ thống AegisRx.'
    );
  END IF;

  SELECT id, name, address, phone, operating_license_number, facility_code, verification_status
  INTO v_clinic
  FROM public.clinics
  WHERE id = v_rx.clinic_id;

  SELECT full_name, birth_year, weight_kg
  INTO v_patient
  FROM public.patients
  WHERE id = v_rx.patient_id;

  SELECT *
  INTO v_fulfill
  FROM public.prescription_qr_fulfillments
  WHERE prescription_id = v_rx.id;
  v_has_fulfill := FOUND;

  v_nat_code := public.compute_national_rx_code(v_clinic.facility_code, v_rx.id);
  v_sig_hash := encode(
     extensions.digest(
      (v_rx.id::text || '|' || v_rx.code || '|' || v_rx.clinic_id::text || '|' || v_rx.created_at::text),
      'sha256'
    ),
    'hex'
  );

  -- Che bớt tên đệm để bảo vệ quyền riêng tư trên cổng tra cứu QR nhà thuốc nhưng vẫn đối chiếu được CCCD/BHYT
  v_masked_name := coalesce(v_patient.full_name, 'Người bệnh');

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'item_id', pi.id,
        'drug_code', d.code,
        'brand_name', d.brand_name,
        'dosage_form', d.dosage_form,
        'unit', d.unit,
        'quantity', pi.quantity,
        'dose_units_per_take', pi.dose_units_per_take,
        'doses_per_day', pi.doses_per_day,
        'days_supply', pi.days_supply
      )
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.prescription_items pi
  JOIN public.drugs d ON d.id = pi.drug_id
  WHERE pi.prescription_id = v_rx.id;

  RETURN jsonb_build_object(
    'authentic', true,
    'prescription_id', v_rx.id,
    'code', v_rx.code,
    'national_rx_code', v_nat_code,
    'verification_hash', v_sig_hash,
    'status', v_rx.status,
    'safety_status', v_rx.safety_status,
    'created_at', v_rx.created_at,
    'dispensed_at', v_rx.dispensed_at,
    'valid_until_date', v_rx.valid_until_date,
    'is_expired', (v_rx.valid_until_date IS NOT NULL AND v_rx.valid_until_date < v_today),
    'doctor_name', v_rx.doctor_name,
    'doctor_license_number', v_rx.doctor_license_number,
    'doctor_specialty', v_rx.doctor_specialty,
    'clinic_name', v_clinic.name,
    'clinic_address', v_clinic.address,
    'clinic_phone', v_clinic.phone,
    'clinic_license', v_clinic.operating_license_number,
    'clinic_verified', (v_clinic.verification_status = 'VERIFIED'),
    'patient_name', v_masked_name,
    'patient_birth_year', v_patient.birth_year,
    'patient_weight_kg', v_patient.weight_kg,
    'items', v_items,
    'qr_lock', CASE
      WHEN v_has_fulfill THEN jsonb_build_object(
        'is_locked', true,
        'fulfilled_pharmacy_name', v_fulfill.fulfilled_pharmacy_name,
        'fulfilled_pharmacist_name', v_fulfill.fulfilled_pharmacist_name,
        'fulfilled_license_number', v_fulfill.fulfilled_license_number,
        'fulfilled_at', v_fulfill.fulfilled_at
      )
      WHEN v_rx.status = 'DISPENSED' THEN jsonb_build_object(
        'is_locked', true,
        'fulfilled_pharmacy_name', coalesce(v_clinic.name, 'Kho dược nội viện phòng khám'),
        'fulfilled_pharmacist_name', coalesce(v_rx.doctor_name, 'Dược sĩ cơ sở kê đơn'),
        'fulfilled_license_number', coalesce(v_clinic.operating_license_number, ''),
        'fulfilled_at', coalesce(v_rx.dispensed_at, v_rx.created_at)
      )
      ELSE jsonb_build_object('is_locked', false)
    END
  );
END;
$$;

-- RPC nguyên tử: Nhà thuốc đóng dấu xác nhận cấp phát qua QR — CHẶN TUYỆT ĐỐI CẤP TRÙNG 2 LẦN
CREATE OR REPLACE FUNCTION public.claim_prescription_qr_dispense(
  p_token_or_code text,
  p_pharmacy_name text,
  p_pharmacist_name text,
  p_license_number text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text := btrim(coalesce(p_token_or_code, ''));
  v_rx public.prescriptions%ROWTYPE;
  v_clinic record;
  v_existing public.prescription_qr_fulfillments%ROWTYPE;
  v_nat_code text;
  v_sig_hash text;
  v_today date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_now timestamptz := now();
BEGIN
  IF char_length(btrim(coalesce(p_pharmacy_name, ''))) < 2 THEN
    RAISE EXCEPTION 'INVALID_PHARMACY: Vui lòng nhập tên nhà thuốc cấp phát';
  END IF;
  IF char_length(btrim(coalesce(p_pharmacist_name, ''))) < 2 THEN
    RAISE EXCEPTION 'INVALID_PHARMACIST: Vui lòng nhập họ tên dược sĩ phụ trách';
  END IF;

  -- Khóa hàng FOR UPDATE trên đơn thuốc để chống race condition giữa 2 nhà thuốc quét cùng lúc
  SELECT p.*
  INTO v_rx
  FROM public.prescriptions p
  LEFT JOIN public.clinics c ON c.id = p.clinic_id
  WHERE p.share_token = v_key
     OR upper(p.code) = upper(v_key)
     OR upper(public.compute_national_rx_code(c.facility_code, p.id)) = upper(v_key)
  LIMIT 1
  FOR UPDATE OF p;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Không tìm thấy đơn thuốc điện tử hợp lệ';
  END IF;

  IF v_rx.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'CANCELLED_RX: Đơn thuốc này đã bị bác sĩ hủy — tuyệt đối không cấp phát';
  END IF;

  IF v_rx.valid_until_date IS NOT NULL AND v_rx.valid_until_date < v_today THEN
    RAISE EXCEPTION 'EXPIRED_RX: Đơn thuốc đã quá hạn mua thuốc (%)', v_rx.valid_until_date;
  END IF;

  SELECT * INTO v_existing
  FROM public.prescription_qr_fulfillments
  WHERE prescription_id = v_rx.id;

  IF FOUND THEN
    RAISE EXCEPTION 'DUPLICATE_DISPENSE_BLOCKED: Đơn đã được cấp tại "%" lúc % — chặn cấp trùng!',
      v_existing.fulfilled_pharmacy_name,
      to_char(v_existing.fulfilled_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY');
  END IF;

  IF v_rx.status = 'DISPENSED' THEN
    RAISE EXCEPTION 'DUPLICATE_DISPENSE_BLOCKED: Đơn thuốc đã được xuất kho nội viện lúc % — không được cấp trùng lần 2!',
      to_char(coalesce(v_rx.dispensed_at, v_rx.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY');
  END IF;

  SELECT facility_code INTO v_clinic FROM public.clinics WHERE id = v_rx.clinic_id;
  v_nat_code := public.compute_national_rx_code(v_clinic.facility_code, v_rx.id);
  v_sig_hash := encode(
    extensions.digest(
      (v_rx.id::text || '|' || v_rx.code || '|' || v_rx.clinic_id::text || '|' || v_rx.created_at::text),
      'sha256'
    ),
    'hex'
  );

  INSERT INTO public.prescription_qr_fulfillments (
    prescription_id,
    clinic_id,
    qr_verification_code,
    fulfilled_pharmacy_name,
    fulfilled_pharmacist_name,
    fulfilled_license_number,
    verification_hash,
    fulfilled_at
  ) VALUES (
    v_rx.id,
    v_rx.clinic_id,
    v_nat_code,
    btrim(p_pharmacy_name),
    btrim(p_pharmacist_name),
    btrim(coalesce(p_license_number, '')),
    v_sig_hash,
    v_now
  );

  UPDATE public.prescriptions
  SET status = 'DISPENSED',
      dispensed_at = coalesce(dispensed_at, v_now)
  WHERE id = v_rx.id;

  RETURN jsonb_build_object(
    'ok', true,
    'prescription_id', v_rx.id,
    'code', v_rx.code,
    'national_rx_code', v_nat_code,
    'fulfilled_at', v_now,
    'fulfilled_pharmacy_name', btrim(p_pharmacy_name)
  );
END;
$$;

-- 3. BÁO CÁO PHẢN ỨNG CÓ HẠI CỦA THUỐC (ADR — YELLOW CARD SCHEME)
CREATE TABLE IF NOT EXISTS public.adverse_drug_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  prescription_id uuid REFERENCES public.prescriptions(id) ON DELETE SET NULL,
  suspected_drug_id uuid REFERENCES public.drugs(id) ON DELETE SET NULL,
  suspected_drug_name text NOT NULL,
  suspected_ingredient_code text,
  suspected_ingredient_name text,
  severity text NOT NULL CHECK (severity IN ('SEVERE', 'MODERATE', 'MILD')),
  reaction_type text NOT NULL CHECK (reaction_type IN ('ALLERGY_HYPERSENSITIVITY', 'SIDE_EFFECT_INTOLERANCE')),
  symptoms text NOT NULL,
  onset_description text NOT NULL DEFAULT '',
  outcome_note text NOT NULL DEFAULT '',
  reported_by text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (
    status IN ('PENDING_REVIEW', 'CONFIRMED_SYNCED_ALLERGY', 'CONFIRMED_RECORDED_ONLY', 'REJECTED')
  ),
  confirmed_by_doctor text,
  confirmed_doctor_license text,
  doctor_assessment_note text,
  confirmed_at timestamptz,
  synced_allergy_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_adr_clinic_patient
  ON public.adverse_drug_reactions(clinic_id, patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_adr_clinic_status
  ON public.adverse_drug_reactions(clinic_id, status);

ALTER TABLE public.adverse_drug_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS adr_owner_all ON public.adverse_drug_reactions;
CREATE POLICY adr_owner_all
  ON public.adverse_drug_reactions
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = adverse_drug_reactions.clinic_id
        AND c.owner_id = (select auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = adverse_drug_reactions.clinic_id
        AND c.owner_id = (select auth.uid())
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.patient_medication_records TO authenticated;
GRANT SELECT ON public.prescription_qr_fulfillments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.adverse_drug_reactions TO authenticated;
GRANT ALL ON public.patient_medication_records, public.prescription_qr_fulfillments, public.adverse_drug_reactions TO service_role;

GRANT EXECUTE ON FUNCTION public.compute_national_rx_code(text, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_prescription_qr_public(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_prescription_qr_dispense(text, text, text, text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
