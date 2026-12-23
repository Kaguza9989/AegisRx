/**
 * AegisRx — Kiểu dữ liệu khớp 100% schema Supabase.
 * KHÔNG thêm cột không tồn tại trong database.
 *
 * Quy ước:
 *  - `XxxRow`    : bản ghi đầy đủ trong DB (chỉ dùng phía server).
 *  - `Xxx`       : kiểu an toàn để gửi ra client (đã loại bỏ trường nhạy cảm).
 */

// ---------- Kiểu nền ----------
export type UUID = string;
/** Chuỗi thời gian ISO 8601 (timestamptz). */
export type Timestamp = string;
/** Chuỗi ngày `YYYY-MM-DD` (date). */
export type DateString = string;

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

// ---------- Enum ----------
export type MealTiming = "BEFORE_MEAL" | "AFTER_MEAL" | "ANYTIME";
export type InteractionSeverity = "SEVERE" | "MODERATE" | "MILD";
export type PrescriptionStatus = "DRAFT" | "DISPENSED" | "CANCELLED";
export type SafetyStatus = "SAFE" | "WARNING" | "CRITICAL_OVERRIDE";
export type DrugReviewStatus = "VERIFIED" | "PENDING_REVIEW";
export type NotificationChannel = "WEB_PUSH" | "ZALO";
export type ReminderScheduleStatus = "ACTIVE" | "PAUSED" | "CANCELLED";
export type DoseLogStatus = "TAKEN" | "MISSED";
export type DoseLogSource = "PATIENT_WEB" | "PUSH_ACTION" | "AUTO_MISSED" | "CLINIC";

export const MEAL_TIMINGS = ["BEFORE_MEAL", "AFTER_MEAL", "ANYTIME"] as const;
export const INTERACTION_SEVERITIES = ["SEVERE", "MODERATE", "MILD"] as const;
export const PRESCRIPTION_STATUSES = ["DRAFT", "DISPENSED", "CANCELLED"] as const;
export const SAFETY_STATUSES = ["SAFE", "WARNING", "CRITICAL_OVERRIDE"] as const;
export const DRUG_REVIEW_STATUSES = ["VERIFIED", "PENDING_REVIEW"] as const;
export const NOTIFICATION_CHANNELS = ["WEB_PUSH", "ZALO"] as const;
export const REMINDER_SCHEDULE_STATUSES = ["ACTIVE", "PAUSED", "CANCELLED"] as const;
export const DOSE_LOG_STATUSES = ["TAKEN", "MISSED"] as const;

// ---------- clinics ----------
export interface Clinic {
  id: UUID;
  owner_id: UUID;
  name: string;
  address: string | null;
  phone: string | null;
  bank_bin: string | null;
  bank_account: string | null;
  bank_account_name: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

// ---------- active_ingredients ----------
export interface ActiveIngredient {
  id: UUID;
  code: string;
  name: string;
  max_daily_mg: number | null;
  max_daily_mg_per_kg: number | null;
  category: string | null;
  warning_note: string | null;
}

// ---------- drugs ----------
export interface Drug {
  id: UUID;
  clinic_id: UUID | null;
  code: string;
  brand_name: string;
  dosage_form: string | null;
  unit: string;
  meal_timing: MealTiming;
  default_doses_per_day: number;
  unit_price: number;
  is_global: boolean;
  created_at: Timestamp;
}

// ---------- drug_ingredients ----------
export interface DrugIngredient {
  drug_id: UUID;
  ingredient_id: UUID;
  amount_mg: number;
}

// ---------- ingredient_interactions ----------
export interface IngredientInteraction {
  id: UUID;
  ingredient_a_id: UUID;
  ingredient_b_id: UUID;
  severity: InteractionSeverity;
  min_separation_hours: number | null;
  mechanism: string | null;
  clinical_advice: string | null;
}

// ---------- inventory_batches ----------
export interface InventoryBatch {
  id: UUID;
  clinic_id: UUID;
  drug_id: UUID;
  batch_number: string;
  expiry_date: DateString;
  quantity_initial: number;
  quantity_remaining: number;
  cost_price: number;
  created_at: Timestamp;
  updated_at: Timestamp;
}

// ---------- patients ----------
export interface Patient {
  id: UUID;
  clinic_id: UUID;
  full_name: string;
  birth_year: number | null;
  weight_kg: number | null;
  phone: string | null;
  /** jsonb string[] */
  allergies: string[];
  notes: string | null;
  created_at: Timestamp;
}

// ---------- prescriptions ----------
/** Bản ghi đầy đủ — CHỈ dùng phía server (chứa doctor_pass_pin_hash). */
export interface PrescriptionRow {
  id: UUID;
  clinic_id: UUID;
  patient_id: UUID;
  code: string;
  diagnosis_note: string | null;
  status: PrescriptionStatus;
  safety_status: SafetyStatus;
  override_reason: string | null;
  safety_report: Json | null;
  schedule_plan: Json | null;
  counseling_note: string | null;
  total_amount: number;
  share_token: string | null;
  doctor_pass_pin_hash: string | null;
  doctor_pass_expires_at: Timestamp | null;
  dispensed_at: Timestamp | null;
  created_at: Timestamp;
}

/** Kiểu an toàn gửi ra client — đã loại bỏ `doctor_pass_pin_hash`. */
export type Prescription = Omit<PrescriptionRow, "doctor_pass_pin_hash">;

/** Danh sách cột an toàn để `select()` khi dữ liệu sẽ gửi ra client. */
export const PRESCRIPTION_PUBLIC_COLUMNS =
  "id, clinic_id, patient_id, code, diagnosis_note, status, safety_status, override_reason, safety_report, schedule_plan, counseling_note, total_amount, share_token, doctor_pass_expires_at, dispensed_at, created_at" as const;

// ---------- prescription_items ----------
export interface AllocatedBatch {
  batch_id: UUID;
  batch_number?: string;
  expiry_date?: DateString;
  quantity: number;
}

export interface PrescriptionItem {
  id: UUID;
  prescription_id: UUID;
  drug_id: UUID;
  quantity: number;
  dose_units_per_take: number;
  doses_per_day: number;
  days_supply: number;
  unit_price: number;
  /** jsonb — được RPC dispense_prescription_fefo ghi vào */
  allocated_batches: AllocatedBatch[] | Json | null;
}

// ---------- audit_logs ----------
export interface AuditLog {
  id: UUID;
  clinic_id: UUID;
  actor_label: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  payload: Json;
  prev_hash: string;
  record_hash: string;
  created_at: Timestamp;
}

// ---------- api_keys ----------
/** Bản ghi đầy đủ — CHỈ dùng phía server (chứa key_hash). */
export interface ApiKeyRow {
  id: UUID;
  clinic_id: UUID;
  name: string;
  key_prefix: string;
  key_hash: string;
  is_active: boolean;
  last_used_at: Timestamp | null;
  created_at: Timestamp;
}

/** Kiểu an toàn gửi ra client — đã loại bỏ `key_hash`. */
export type ApiKey = Omit<ApiKeyRow, "key_hash">;

/** Danh sách cột an toàn để `select()` khi dữ liệu sẽ gửi ra client. */
export const API_KEY_PUBLIC_COLUMNS =
  "id, clinic_id, name, key_prefix, is_active, last_used_at, created_at" as const;

// ---------- RPC ----------
export interface DispensePrescriptionFefoArgs {
  p_prescription_id: UUID;
  p_clinic_id: UUID;
}

export interface AtomicDeductBatchUnitArgs {
  p_batch_id: UUID;
  p_clinic_id: UUID;
  p_qty: number;
}

// ---------- Chuyên khảo thuốc mở rộng (Tra cứu v1) ----------
export interface DrugMonographFields {
  indications: string | null;
  dosage_guide: string | null;
  contraindications: string | null;
  side_effects: string | null;
  reference_source: string | null;
  review_status: DrugReviewStatus;
  reviewed_by: string | null;
  reviewed_at: Timestamp | null;
  review_note: string | null;
}

export interface EnrichedDrugIngredient {
  ingredient_id: UUID;
  code: string;
  name: string;
  amount_mg: number;
  max_daily_mg: number | null;
  max_daily_mg_per_kg: number | null;
  category: string | null;
  warning_note: string | null;
}

export interface EnrichedDrugInteraction {
  id: UUID;
  other_ingredient_id: UUID;
  other_ingredient_code: string;
  other_ingredient_name: string;
  severity: InteractionSeverity;
  min_separation_hours: number | null;
  mechanism: string | null;
  clinical_advice: string | null;
  related_brand_names: string[];
}

export interface EnrichedDrugCatalogItem extends Drug, DrugMonographFields {
  therapeutic_group: string;
  ingredients: EnrichedDrugIngredient[];
  interactions_count: number;
  available_stock: number | null;
}

export interface DrugDetailPayload extends EnrichedDrugCatalogItem {
  interactions: EnrichedDrugInteraction[];
}

// ---------- notification_consents ----------
export interface NotificationConsent {
  id: UUID;
  prescription_id: UUID;
  clinic_id: UUID;
  patient_id: UUID;
  channel: NotificationChannel;
  is_granted: boolean;
  timezone: string;
  device_platform: string | null;
  consented_at: Timestamp | null;
  revoked_at: Timestamp | null;
  updated_at: Timestamp;
}

// ---------- push_subscriptions (CHỈ dùng phía server) ----------
export interface PushSubscriptionRow {
  id: UUID;
  consent_id: UUID | null;
  prescription_id: UUID;
  clinic_id: UUID;
  endpoint: string;
  p256dh: string;
  auth: string;
  timezone: string;
  user_agent: string | null;
  is_active: boolean;
  last_notified_at: Timestamp | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

// ---------- medication_reminder_schedules ----------
export interface ReminderDrugSummary {
  drug_id: UUID;
  drug_code?: string;
  brand_name: string;
  dose_text: string;
  meal_instruction: string;
}

export interface MedicationReminderSchedule {
  id: UUID;
  prescription_id: UUID;
  clinic_id: UUID;
  patient_id: UUID;
  period: "MORNING" | "NOON" | "EVENING";
  remind_time: string;
  timezone: string;
  start_date: DateString;
  end_date: DateString;
  drugs_summary: ReminderDrugSummary[];
  status: ReminderScheduleStatus;
  schedule_version: number;
  last_sent_date: DateString | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

// ---------- prescription_dose_logs ----------
export interface PrescriptionDoseLog {
  id: UUID;
  prescription_id: UUID;
  share_token: string;
  dose_date: DateString;
  period: "MORNING" | "NOON" | "EVENING";
  taken: boolean;
  status: DoseLogStatus;
  source: DoseLogSource;
  note: string;
  taken_at: Timestamp;
  updated_at: Timestamp;
}

export interface AdherenceDayEntry {
  date: DateString;
  period: "MORNING" | "NOON" | "EVENING";
  status: DoseLogStatus | "PENDING";
  recorded_at: Timestamp | null;
  note: string;
  source?: DoseLogSource;
}

export interface PrescriptionAdherenceSummary {
  prescription_id: UUID;
  expected_slots: number;
  taken_slots: number;
  missed_slots: number;
  pending_today_slots: number;
  adherence_percent: number | null;
  consent_granted: boolean;
  schedule_status: "ACTIVE" | "PAUSED" | "CANCELLED" | "NONE";
  timezone: string;
  schedule_version: number;
  active_periods: Array<"MORNING" | "NOON" | "EVENING">;
  entries: AdherenceDayEntry[];
}

// ---------- patient_medication_records (Danh sách thuốc hợp nhất FMK - Đan Mạch) ----------
export type MedicationRecordSourceType = "PRESCRIPTION" | "OUTSIDE";
export type MedicationRecordStatus = "ACTIVE" | "DISCONTINUED";

export interface PatientMedicationRecord {
  id: UUID;
  clinic_id: UUID;
  patient_id: UUID;
  source_type: MedicationRecordSourceType;
  prescription_id: UUID | null;
  prescription_item_id: UUID | null;
  drug_id: UUID | null;
  custom_drug_name: string;
  dose_units_per_take: number;
  doses_per_day: number;
  source_label: string;
  status: MedicationRecordStatus;
  discontinued_at: Timestamp | null;
  discontinued_by: string | null;
  discontinued_reason: string | null;
  started_at: Timestamp;
  updated_at: Timestamp;
}

export interface UnifiedMedicationEntry {
  key: string;
  record_id: UUID | null;
  source_type: MedicationRecordSourceType;
  source_label: string;
  prescription_id: UUID | null;
  prescription_code: string | null;
  prescription_item_id: UUID | null;
  drug_id: UUID | null;
  drug_code: string | null;
  brand_name: string;
  dosage_form: string | null;
  unit: string;
  dose_units_per_take: number;
  doses_per_day: number;
  days_supply: number | null;
  status: MedicationRecordStatus;
  started_at: Timestamp;
  discontinued_at: Timestamp | null;
  discontinued_by: string | null;
  discontinued_reason: string | null;
  ingredients: Array<{ code: string; name: string; amount_mg: number }>;
}

// ---------- prescription_qr_fulfillments (Mã QR Xác thực Đơn điện tử & Chống cấp trùng) ----------
export interface PrescriptionQrFulfillment {
  prescription_id: UUID;
  clinic_id: UUID;
  qr_verification_code: string;
  fulfilled_pharmacy_name: string;
  fulfilled_pharmacist_name: string;
  fulfilled_license_number: string;
  verification_hash: string;
  fulfilled_at: Timestamp;
}

// ---------- adverse_drug_reactions (Báo cáo ADR Yellow Card - Anh Quốc) ----------
export type AdrReactionType =
  | "ALLERGY_HYPERSENSITIVITY"
  | "SIDE_EFFECT_INTOLERANCE";
export type AdrReportStatus =
  | "PENDING_REVIEW"
  | "CONFIRMED_SYNCED_ALLERGY"
  | "CONFIRMED_RECORDED_ONLY"
  | "REJECTED";

export interface AdverseDrugReaction {
  id: UUID;
  clinic_id: UUID;
  patient_id: UUID;
  prescription_id: UUID | null;
  suspected_drug_id: UUID | null;
  suspected_drug_name: string;
  suspected_ingredient_code: string | null;
  suspected_ingredient_name: string | null;
  severity: InteractionSeverity;
  reaction_type: AdrReactionType;
  symptoms: string;
  onset_description: string;
  outcome_note: string;
  reported_by: string;
  status: AdrReportStatus;
  confirmed_by_doctor: string | null;
  confirmed_doctor_license: string | null;
  doctor_assessment_note: string | null;
  confirmed_at: Timestamp | null;
  synced_allergy_code: string | null;
  created_at: Timestamp;
}
