import type { HomeVital } from "@/lib/home-vitals-shared";

export type DosePeriod = "MORNING" | "NOON" | "EVENING";

export interface RestoredBatchRecord {
  batch_id: string;
  batch_number: string;
  restored_quantity: number;
}

export interface DoseCheckinRecord {
  taken: boolean;
  taken_at: string;
  note?: string;
  source?: "PATIENT_WEB" | "PUSH_ACTION" | "AUTO_MISSED" | "CLINIC";
}

export interface ReminderScheduleMetaEntry {
  period: DosePeriod;
  remind_time: string;
  status: "ACTIVE" | "PAUSED" | "CANCELLED";
  last_sent_date: string | null;
  start_date: string;
  end_date: string;
  drugs_summary: Array<{
    drug_id: string;
    drug_code?: string;
    brand_name: string;
    dose_text: string;
    meal_instruction: string;
  }>;
}

export interface ReminderConfigMeta {
  is_granted: boolean;
  channel: "WEB_PUSH";
  timezone: string;
  device_platform: string | null;
  consented_at: string | null;
  revoked_at: string | null;
  schedule_version: number;
  schedules: ReminderScheduleMetaEntry[];
}

export interface PrescriptionMeta {
  doctor_id: string;
  doctor_name: string;
  doctor_specialty: string;
  doctor_license_number: string;
  valid_until_date: string;
  follow_up_date: string | null;
  responsibility_confirmed: boolean;
  responsibility_confirmed_at: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  cancelled_by?: string | null;
  restored_batches?: RestoredBatchRecord[];
  dose_checkins?: Record<string, DoseCheckinRecord>;
  /** Chỉ số đo tại nhà lưu dự phòng khi chưa có bảng riêng. */
  home_vitals?: HomeVital[];
  /** Cấu hình lịch nhắc & đồng ý nhận thông báo (không chứa khóa push bí mật). */
  reminder_config?: ReminderConfigMeta;
  /** Lịch sử chỉnh sửa đơn thuốc gần nhất. */
  updated_at?: string | null;
}

export function addDaysIso(dateStr: string, days: number): string {
  const baseMs = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(baseMs)) return dateStr;
  const next = new Date(baseMs);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/**
 * Xóa bỏ mọi trường nhạy cảm phía server (như `encrypted_push_subs`) khỏi `safety_report`
 * trước khi trả dữ liệu ra Client Component hoặc JSON API.
 */
export function sanitizeSafetyReportForClient<T>(safetyReport: T): T {
  if (!safetyReport || typeof safetyReport !== "object") {
    return safetyReport;
  }
  const root = safetyReport as Record<string, unknown>;
  if (!root.prescription_meta || typeof root.prescription_meta !== "object") {
    return safetyReport;
  }
  const meta = { ...(root.prescription_meta as Record<string, unknown>) };
  if ("encrypted_push_subs" in meta) {
    delete meta.encrypted_push_subs;
    return {
      ...root,
      prescription_meta: meta,
    } as T;
  }
  return safetyReport;
}

export function extractPrescriptionMeta(
  safetyReport: unknown,
): PrescriptionMeta {
  const fallback: PrescriptionMeta = {
    doctor_id: "",
    doctor_name: "BS.CKI Nguyễn Minh Hoàng",
    doctor_specialty: "Nội tổng quát - Tim mạch",
    doctor_license_number: "004518/HCM-CCHN",
    valid_until_date: "",
    follow_up_date: null,
    responsibility_confirmed: false,
    responsibility_confirmed_at: null,
    dose_checkins: {},
  };

  if (!safetyReport || typeof safetyReport !== "object") {
    return fallback;
  }

  const root = safetyReport as Record<string, unknown>;
  const raw = root.prescription_meta;
  if (!raw || typeof raw !== "object") {
    return fallback;
  }

  const m = raw as Record<string, unknown>;
  return {
    doctor_id: typeof m.doctor_id === "string" ? m.doctor_id : fallback.doctor_id,
    doctor_name:
      typeof m.doctor_name === "string" && m.doctor_name.trim()
        ? m.doctor_name.trim()
        : fallback.doctor_name,
    doctor_specialty:
      typeof m.doctor_specialty === "string"
        ? m.doctor_specialty
        : fallback.doctor_specialty,
    doctor_license_number:
      typeof m.doctor_license_number === "string" && m.doctor_license_number.trim()
        ? m.doctor_license_number.trim()
        : fallback.doctor_license_number,
    valid_until_date:
      typeof m.valid_until_date === "string" ? m.valid_until_date : "",
    follow_up_date:
      typeof m.follow_up_date === "string" && m.follow_up_date.trim()
        ? m.follow_up_date.trim()
        : null,
    responsibility_confirmed: Boolean(m.responsibility_confirmed),
    responsibility_confirmed_at:
      typeof m.responsibility_confirmed_at === "string"
        ? m.responsibility_confirmed_at
        : null,
    cancelled_at:
      typeof m.cancelled_at === "string" ? m.cancelled_at : null,
    cancel_reason:
      typeof m.cancel_reason === "string" ? m.cancel_reason : null,
    cancelled_by:
      typeof m.cancelled_by === "string" ? m.cancelled_by : null,
    restored_batches: Array.isArray(m.restored_batches)
      ? (m.restored_batches as RestoredBatchRecord[])
      : undefined,
    dose_checkins:
      m.dose_checkins && typeof m.dose_checkins === "object"
        ? (m.dose_checkins as Record<string, DoseCheckinRecord>)
        : {},
    home_vitals: Array.isArray(m.home_vitals)
      ? (m.home_vitals as HomeVital[])
      : undefined,
    reminder_config:
      m.reminder_config && typeof m.reminder_config === "object"
        ? (m.reminder_config as ReminderConfigMeta)
        : undefined,
    updated_at: typeof m.updated_at === "string" ? m.updated_at : null,
  };
}

export function mergePrescriptionMeta(
  safetyReport: unknown,
  patch: Partial<PrescriptionMeta> & { encrypted_push_subs?: string | null },
): Record<string, unknown> {
  const base =
    safetyReport && typeof safetyReport === "object"
      ? { ...(safetyReport as Record<string, unknown>) }
      : {};
  const existingRawMeta =
    base.prescription_meta && typeof base.prescription_meta === "object"
      ? ({ ...(base.prescription_meta as Record<string, unknown>) })
      : {};
  const current = extractPrescriptionMeta(base);
  const merged: Record<string, unknown> = {
    ...existingRawMeta,
    ...current,
    ...patch,
    dose_checkins: {
      ...(current.dose_checkins ?? {}),
      ...(patch.dose_checkins ?? {}),
    },
  };
  if (patch.encrypted_push_subs === null) {
    delete merged.encrypted_push_subs;
  }
  return {
    ...base,
    prescription_meta: merged,
  };
}

export function getCheckinKey(dateStr: string, period: DosePeriod): string {
  return `${dateStr}:${period}`;
}
