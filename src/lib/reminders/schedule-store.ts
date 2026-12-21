import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { ScheduleSlot } from "@/lib/clinical/safety-engine";
import {
  addDaysIso,
  extractPrescriptionMeta,
  mergePrescriptionMeta,
  type DosePeriod,
  type ReminderConfigMeta,
  type ReminderScheduleMetaEntry,
} from "@/lib/prescription-meta";
import { isMissingSchemaError } from "@/lib/schema-compat";
import type { Drug, Json, PrescriptionItem } from "@/lib/types";

import {
  formatUtcIsoToLocalDate,
  normalizeTimeZone,
} from "./timezone";
import type { StoredPushSubscription } from "./web-push-server";

function getEncryptionKey(): Buffer {
  const secret =
    process.env.VAPID_PRIVATE_KEY ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "aegisrx-dev-encryption-key";
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptPushSubscriptions(subs: StoredPushSubscription[]): string {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plain = Buffer.from(JSON.stringify(subs), "utf8");
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}.${tag.toString("hex")}.${encrypted.toString("hex")}`;
}

export function decryptPushSubscriptions(
  encoded: unknown,
): StoredPushSubscription[] {
  if (!encoded || typeof encoded !== "string") return [];
  const parts = encoded.split(".");
  if (parts.length !== 3) return [];
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const key = getEncryptionKey();
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    const parsed = JSON.parse(plain.toString("utf8"));
    return Array.isArray(parsed) ? (parsed as StoredPushSubscription[]) : [];
  } catch {
    return [];
  }
}

export interface DerivedScheduleDraft {
  period: DosePeriod;
  remind_time: string;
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

export function deriveReminderSlotsFromPrescription(params: {
  createdAtIso: string;
  dispensedAtIso: string | null;
  schedulePlan: unknown;
  items: Pick<
    PrescriptionItem,
    "drug_id" | "dose_units_per_take" | "doses_per_day" | "days_supply"
  >[];
  drugMap: Map<string, Pick<Drug, "id" | "code" | "brand_name" | "unit" | "meal_timing">>;
  timezone: string;
  overrideTimes?: Partial<Record<DosePeriod, string>>;
}): {
  start_date: string;
  end_date: string;
  slots: DerivedScheduleDraft[];
} {
  const tz = normalizeTimeZone(params.timezone);
  const startDate =
    formatUtcIsoToLocalDate(
      params.dispensedAtIso ?? params.createdAtIso,
      tz,
    ) || formatUtcIsoToLocalDate(new Date().toISOString(), tz);
  const maxDays = Math.max(
    1,
    ...params.items.map((i) => Math.round(Number(i.days_supply) || 1)),
  );
  const endDate = addDaysIso(startDate, maxDays - 1);

  const buckets: Record<
    DosePeriod,
    {
      hasBeforeMeal: boolean;
      drugs: DerivedScheduleDraft["drugs_summary"];
    }
  > = {
    MORNING: { hasBeforeMeal: false, drugs: [] },
    NOON: { hasBeforeMeal: false, drugs: [] },
    EVENING: { hasBeforeMeal: false, drugs: [] },
  };

  const slotsArray = Array.isArray(params.schedulePlan)
    ? (params.schedulePlan as ScheduleSlot[])
    : [];

  if (slotsArray.length > 0) {
    for (const slot of slotsArray) {
      const targetPeriod: DosePeriod =
        slot.period === "MORNING"
          ? "MORNING"
          : slot.period === "NOON"
            ? "NOON"
            : "EVENING";
      for (const d of slot.drugs) {
        const drug = params.drugMap.get(d.drug_id);
        if (d.meal_timing === "BEFORE_MEAL") {
          buckets[targetPeriod].hasBeforeMeal = true;
        }
        buckets[targetPeriod].drugs.push({
          drug_id: d.drug_id,
          drug_code: drug?.code,
          brand_name: d.brand_name,
          dose_text: `${d.dose_units_per_take} ${d.unit}`,
          meal_instruction: d.meal_instruction,
        });
      }
    }
  } else {
    for (const item of params.items) {
      const drug = params.drugMap.get(item.drug_id);
      const brand = drug?.brand_name ?? "Thuốc trong đơn";
      const unit = drug?.unit ?? "viên";
      const doses = Math.round(Number(item.doses_per_day) || 1);
      const meal =
        drug?.meal_timing === "BEFORE_MEAL"
          ? "Uống trước ăn 30 phút"
          : drug?.meal_timing === "AFTER_MEAL"
            ? "Uống sau bữa ăn"
            : "Uống đúng giờ cố định";

      const pushEntry = (period: DosePeriod) => {
        if (drug?.meal_timing === "BEFORE_MEAL") {
          buckets[period].hasBeforeMeal = true;
        }
        buckets[period].drugs.push({
          drug_id: item.drug_id,
          drug_code: drug?.code,
          brand_name: brand,
          dose_text: `${item.dose_units_per_take} ${unit}`,
          meal_instruction: meal,
        });
      };

      if (doses >= 1) pushEntry("MORNING");
      if (doses >= 3) pushEntry("NOON");
      if (doses >= 2) pushEntry("EVENING");
    }
  }

  const slots: DerivedScheduleDraft[] = [];
  const periods: DosePeriod[] = ["MORNING", "NOON", "EVENING"];
  for (const period of periods) {
    const bucket = buckets[period];
    if (bucket.drugs.length === 0) continue;
    const defaultTime =
      period === "MORNING"
        ? bucket.hasBeforeMeal
          ? "06:30"
          : "07:00"
        : period === "NOON"
          ? "12:00"
          : bucket.hasBeforeMeal
            ? "17:30"
            : "19:00";

    slots.push({
      period,
      remind_time: params.overrideTimes?.[period] ?? defaultTime,
      start_date: startDate,
      end_date: endDate,
      drugs_summary: bucket.drugs,
    });
  }

  return { start_date: startDate, end_date: endDate, slots };
}

/**
 * Đọc cấu hình lịch nhắc hiện tại (ưu tiên bảng SQL `notification_consents` & `medication_reminder_schedules`,
 * nếu chưa migrate thì đọc từ `prescription_meta.reminder_config`).
 */
export async function loadReminderState(
  db: SupabaseClient,
  prescriptionId: string,
): Promise<{
  config: ReminderConfigMeta;
  subscriptions: StoredPushSubscription[];
  prescriptionStatus: "DRAFT" | "DISPENSED" | "CANCELLED";
  shareToken: string | null;
  clinicId: string;
  patientId: string;
  storage: "tables" | "meta_fallback";
} | null> {
  const { data: rx, error: rxErr } = await db
    .from("prescriptions")
    .select(
      "id, clinic_id, patient_id, share_token, status, created_at, dispensed_at, schedule_plan, safety_report",
    )
    .eq("id", prescriptionId)
    .maybeSingle<{
      id: string;
      clinic_id: string;
      patient_id: string;
      share_token: string | null;
      status: "DRAFT" | "DISPENSED" | "CANCELLED";
      created_at: string;
      dispensed_at: string | null;
      schedule_plan: unknown;
      safety_report: unknown;
    }>();

  if (rxErr || !rx) return null;

  const meta = extractPrescriptionMeta(rx.safety_report);
  const rawMeta =
    rx.safety_report &&
    typeof rx.safety_report === "object" &&
    (rx.safety_report as Record<string, unknown>).prescription_meta &&
    typeof (rx.safety_report as Record<string, unknown>).prescription_meta ===
      "object"
      ? ((rx.safety_report as Record<string, unknown>)
          .prescription_meta as Record<string, unknown>)
      : {};

  // Kiểm tra bảng SQL chuẩn trước
  const [consentRes, schedRes, subsRes] = await Promise.all([
    db
      .from("notification_consents")
      .select(
        "is_granted, timezone, device_platform, consented_at, revoked_at",
      )
      .eq("prescription_id", prescriptionId)
      .eq("channel", "WEB_PUSH")
      .maybeSingle<{
        is_granted: boolean;
        timezone: string;
        device_platform: string | null;
        consented_at: string | null;
        revoked_at: string | null;
      }>(),
    db
      .from("medication_reminder_schedules")
      .select(
        "period, remind_time, timezone, start_date, end_date, drugs_summary, status, schedule_version, last_sent_date",
      )
      .eq("prescription_id", prescriptionId),
    db
      .from("push_subscriptions")
      .select(
        "endpoint, p256dh, auth, timezone, user_agent, is_active, last_notified_at",
      )
      .eq("prescription_id", prescriptionId)
      .eq("is_active", true),
  ]);

  const hasTables =
    !isMissingSchemaError(consentRes.error) &&
    !isMissingSchemaError(schedRes.error) &&
    !isMissingSchemaError(subsRes.error);

  if (hasTables && (consentRes.data || (schedRes.data && schedRes.data.length > 0))) {
    const schedRows = (schedRes.data ?? []) as Array<{
      period: DosePeriod;
      remind_time: string;
      timezone: string;
      start_date: string;
      end_date: string;
      drugs_summary: ReminderScheduleMetaEntry["drugs_summary"];
      status: ReminderScheduleMetaEntry["status"];
      schedule_version: number;
      last_sent_date: string | null;
    }>;

    const maxVer = Math.max(
      1,
      ...schedRows.map((s) => Number(s.schedule_version) || 1),
    );

    return {
      config: {
        is_granted: Boolean(consentRes.data?.is_granted),
        channel: "WEB_PUSH",
        timezone: normalizeTimeZone(
          consentRes.data?.timezone ?? schedRows[0]?.timezone,
        ),
        device_platform: consentRes.data?.device_platform ?? null,
        consented_at: consentRes.data?.consented_at ?? null,
        revoked_at: consentRes.data?.revoked_at ?? null,
        schedule_version: maxVer,
        schedules: schedRows.map((s) => ({
          period: s.period,
          remind_time: s.remind_time,
          status: rx.status === "CANCELLED" ? "CANCELLED" : s.status,
          last_sent_date: s.last_sent_date,
          start_date: s.start_date,
          end_date: s.end_date,
          drugs_summary: Array.isArray(s.drugs_summary) ? s.drugs_summary : [],
        })),
      },
      subscriptions: (subsRes.data ?? []) as StoredPushSubscription[],
      prescriptionStatus: rx.status,
      shareToken: rx.share_token,
      clinicId: rx.clinic_id,
      patientId: rx.patient_id,
      storage: "tables",
    };
  }

  // Fallback từ prescription_meta
  if (meta.reminder_config) {
    const normalizedSchedules = meta.reminder_config.schedules.map((s) => ({
      ...s,
      status: rx.status === "CANCELLED" ? ("CANCELLED" as const) : s.status,
    }));
    return {
      config: {
        ...meta.reminder_config,
        is_granted:
          rx.status === "CANCELLED"
            ? false
            : Boolean(meta.reminder_config.is_granted),
        schedules: normalizedSchedules,
      },
      subscriptions:
        rx.status === "CANCELLED"
          ? []
          : decryptPushSubscriptions(rawMeta.encrypted_push_subs).filter(
              (s) => s.is_active,
            ),
      prescriptionStatus: rx.status,
      shareToken: rx.share_token,
      clinicId: rx.clinic_id,
      patientId: rx.patient_id,
      storage: "meta_fallback",
    };
  }

  // Chưa có lịch nào -> tự dựng từ prescription_items hiện tại
  const itemsRes = await db
    .from("prescription_items")
    .select("drug_id, dose_units_per_take, doses_per_day, days_supply")
    .eq("prescription_id", prescriptionId);
  const items = (itemsRes.data ?? []) as Pick<
    PrescriptionItem,
    "drug_id" | "dose_units_per_take" | "doses_per_day" | "days_supply"
  >[];
  const drugIds = Array.from(new Set(items.map((i) => i.drug_id)));
  const drugMap = new Map<
    string,
    Pick<Drug, "id" | "code" | "brand_name" | "unit" | "meal_timing">
  >();
  if (drugIds.length > 0) {
    const drugsRes = await db
      .from("drugs")
      .select("id, code, brand_name, unit, meal_timing")
      .in("id", drugIds);
    for (const d of (drugsRes.data ?? []) as Pick<
      Drug,
      "id" | "code" | "brand_name" | "unit" | "meal_timing"
    >[]) {
      drugMap.set(d.id, d);
    }
  }

  const derived = deriveReminderSlotsFromPrescription({
    createdAtIso: rx.created_at,
    dispensedAtIso: rx.dispensed_at,
    schedulePlan: rx.schedule_plan,
    items,
    drugMap,
    timezone: "Asia/Ho_Chi_Minh",
  });

  return {
    config: {
      is_granted: false,
      channel: "WEB_PUSH",
      timezone: "Asia/Ho_Chi_Minh",
      device_platform: null,
      consented_at: null,
      revoked_at: null,
      schedule_version: 1,
      schedules: derived.slots.map((slot) => ({
        period: slot.period,
        remind_time: slot.remind_time,
        status: rx.status === "CANCELLED" ? "CANCELLED" : "PAUSED",
        last_sent_date: null,
        start_date: slot.start_date,
        end_date: slot.end_date,
        drugs_summary: slot.drugs_summary,
      })),
    },
    subscriptions: [],
    prescriptionStatus: rx.status,
    shareToken: rx.share_token,
    clinicId: rx.clinic_id,
    patientId: rx.patient_id,
    storage: hasTables ? "tables" : "meta_fallback",
  };
}

/**
 * Đồng bộ lại toàn bộ lịch nhắc của 1 đơn thuốc (gọi khi tạo đơn mới, sửa đơn, đổi giờ nhắc, đổi múi giờ).
 * Nếu đơn bị bỏ bớt buổi (VD từ 3 lần/ngày xuống 2 lần/ngày), buổi bị bỏ sẽ chuyển sang `PAUSED`.
 */
export async function syncReminderSchedulesForPrescription(
  db: SupabaseClient,
  prescriptionId: string,
  options?: {
    timezone?: string;
    overrideTimes?: Partial<Record<DosePeriod, string>>;
    bumpVersion?: boolean;
    preserveConsent?: boolean;
  },
): Promise<ReminderConfigMeta | null> {
  const { data: rx, error: rxErr } = await db
    .from("prescriptions")
    .select(
      "id, clinic_id, patient_id, share_token, status, created_at, dispensed_at, schedule_plan, safety_report",
    )
    .eq("id", prescriptionId)
    .maybeSingle<{
      id: string;
      clinic_id: string;
      patient_id: string;
      share_token: string | null;
      status: "DRAFT" | "DISPENSED" | "CANCELLED";
      created_at: string;
      dispensed_at: string | null;
      schedule_plan: unknown;
      safety_report: unknown;
    }>();

  if (rxErr || !rx) return null;

  const existing = await loadReminderState(db, prescriptionId);
  const currentConfig = existing?.config;
  const tz = normalizeTimeZone(options?.timezone ?? currentConfig?.timezone);

  const itemsRes = await db
    .from("prescription_items")
    .select("drug_id, dose_units_per_take, doses_per_day, days_supply")
    .eq("prescription_id", prescriptionId);
  const items = (itemsRes.data ?? []) as Pick<
    PrescriptionItem,
    "drug_id" | "dose_units_per_take" | "doses_per_day" | "days_supply"
  >[];
  const drugIds = Array.from(new Set(items.map((i) => i.drug_id)));
  const drugMap = new Map<
    string,
    Pick<Drug, "id" | "code" | "brand_name" | "unit" | "meal_timing">
  >();
  if (drugIds.length > 0) {
    const drugsRes = await db
      .from("drugs")
      .select("id, code, brand_name, unit, meal_timing")
      .in("id", drugIds);
    for (const d of (drugsRes.data ?? []) as Pick<
      Drug,
      "id" | "code" | "brand_name" | "unit" | "meal_timing"
    >[]) {
      drugMap.set(d.id, d);
    }
  }

  const prevTimes: Partial<Record<DosePeriod, string>> = {};
  const prevSentByPeriod = new Map<DosePeriod, string | null>();
  for (const s of currentConfig?.schedules ?? []) {
    prevTimes[s.period] = s.remind_time;
    prevSentByPeriod.set(s.period, s.last_sent_date);
  }

  const mergedTimes: Partial<Record<DosePeriod, string>> = {
    ...prevTimes,
    ...(options?.overrideTimes ?? {}),
  };

  const derived = deriveReminderSlotsFromPrescription({
    createdAtIso: rx.created_at,
    dispensedAtIso: rx.dispensed_at,
    schedulePlan: rx.schedule_plan,
    items,
    drugMap,
    timezone: tz,
    overrideTimes: mergedTimes,
  });

  const activePeriodSet = new Set(derived.slots.map((s) => s.period));
  const isGranted =
    rx.status !== "CANCELLED" &&
    (options?.preserveConsent === false
      ? false
      : Boolean(currentConfig?.is_granted));
  const nextVersion =
    (currentConfig?.schedule_version ?? 0) + (options?.bumpVersion === false ? 0 : 1);

  const nextSchedules: ReminderScheduleMetaEntry[] = [];
  const allPeriods: DosePeriod[] = ["MORNING", "NOON", "EVENING"];

  for (const period of allPeriods) {
    const draft = derived.slots.find((s) => s.period === period);
    const hadBefore = (currentConfig?.schedules ?? []).some(
      (s) => s.period === period,
    );

    if (draft) {
      nextSchedules.push({
        period,
        remind_time: draft.remind_time,
        status:
          rx.status === "CANCELLED"
            ? "CANCELLED"
            : isGranted
              ? "ACTIVE"
              : "PAUSED",
        last_sent_date: prevSentByPeriod.get(period) ?? null,
        start_date: draft.start_date,
        end_date: draft.end_date,
        drugs_summary: draft.drugs_summary,
      });
    } else if (hadBefore && !activePeriodSet.has(period)) {
      // Buổi đã từng có nhưng bác sĩ sửa đơn bỏ đi -> chuyển sang PAUSED (hoặc CANCELLED nếu hủy đơn)
      nextSchedules.push({
        period,
        remind_time: prevTimes[period] ?? "12:00",
        status: rx.status === "CANCELLED" ? "CANCELLED" : "PAUSED",
        last_sent_date: prevSentByPeriod.get(period) ?? null,
        start_date: derived.start_date,
        end_date: derived.end_date,
        drugs_summary: [],
      });
    }
  }

  const nextConfig: ReminderConfigMeta = {
    is_granted: isGranted,
    channel: "WEB_PUSH",
    timezone: tz,
    device_platform: currentConfig?.device_platform ?? null,
    consented_at: currentConfig?.consented_at ?? null,
    revoked_at: currentConfig?.revoked_at ?? null,
    schedule_version: Math.max(1, nextVersion),
    schedules: nextSchedules,
  };

  // 1. Lưu vào prescription_meta (luôn đảm bảo tương thích ngược tức thì)
  const nextReport = mergePrescriptionMeta(rx.safety_report, {
    reminder_config: nextConfig,
  });
  await db
    .from("prescriptions")
    .update({ safety_report: nextReport as unknown as Json })
    .eq("id", prescriptionId);

  // 2. Đồng bộ sang bảng SQL chuẩn nếu đã chạy migration
  const nowIso = new Date().toISOString();
  try {
    const rows = nextSchedules.map((s) => ({
      prescription_id: prescriptionId,
      clinic_id: rx.clinic_id,
      patient_id: rx.patient_id,
      period: s.period,
      remind_time: s.remind_time,
      timezone: tz,
      start_date: s.start_date,
      end_date: s.end_date,
      drugs_summary: s.drugs_summary as unknown as Json,
      status: s.status,
      schedule_version: nextConfig.schedule_version,
      last_sent_date: s.last_sent_date,
      updated_at: nowIso,
    }));
    if (rows.length > 0) {
      const { error: schedErr } = await db
        .from("medication_reminder_schedules")
        .upsert(rows, { onConflict: "prescription_id,period" });
      if (schedErr && !isMissingSchemaError(schedErr)) {
        void schedErr;
      }
    }
    const { error: consErr } = await db
      .from("notification_consents")
      .upsert(
        {
          prescription_id: prescriptionId,
          clinic_id: rx.clinic_id,
          patient_id: rx.patient_id,
          channel: "WEB_PUSH",
          is_granted: isGranted,
          timezone: tz,
          device_platform: nextConfig.device_platform,
          consented_at: nextConfig.consented_at,
          revoked_at: nextConfig.revoked_at,
          updated_at: nowIso,
        },
        { onConflict: "prescription_id,channel" },
      );
    if (consErr && !isMissingSchemaError(consErr)) {
      void consErr;
    }
  } catch {
    // Bỏ qua nếu bảng SQL chưa được tạo
  }

  return nextConfig;
}

/**
 * Hủy toàn bộ lịch nhắc & vô hiệu hóa Web Push subscription ngay khi hủy đơn thuốc.
 */
export async function cancelReminderSchedulesForPrescription(
  db: SupabaseClient,
  prescriptionId: string,
): Promise<void> {
  const { data: rx } = await db
    .from("prescriptions")
    .select("id, safety_report")
    .eq("id", prescriptionId)
    .maybeSingle<{ id: string; safety_report: unknown }>();
  if (!rx) return;

  const nowIso = new Date().toISOString();
  const meta = extractPrescriptionMeta(rx.safety_report);
  const currentConfig = meta.reminder_config;

  const nextConfig: ReminderConfigMeta = {
    is_granted: false,
    channel: "WEB_PUSH",
    timezone: currentConfig?.timezone ?? "Asia/Ho_Chi_Minh",
    device_platform: currentConfig?.device_platform ?? null,
    consented_at: currentConfig?.consented_at ?? null,
    revoked_at: nowIso,
    schedule_version: (currentConfig?.schedule_version ?? 0) + 1,
    schedules: (currentConfig?.schedules ?? []).map((s) => ({
      ...s,
      status: "CANCELLED" as const,
    })),
  };

  const nextReport = mergePrescriptionMeta(rx.safety_report, {
    reminder_config: nextConfig,
    encrypted_push_subs: null,
  });

  await db
    .from("prescriptions")
    .update({ safety_report: nextReport as unknown as Json })
    .eq("id", prescriptionId);

  try {
    await Promise.all([
      db
        .from("medication_reminder_schedules")
        .update({
          status: "CANCELLED",
          schedule_version: nextConfig.schedule_version,
          updated_at: nowIso,
        })
        .eq("prescription_id", prescriptionId),
      db
        .from("notification_consents")
        .update({
          is_granted: false,
          revoked_at: nowIso,
          updated_at: nowIso,
        })
        .eq("prescription_id", prescriptionId),
      db
        .from("push_subscriptions")
        .update({ is_active: false, updated_at: nowIso })
        .eq("prescription_id", prescriptionId),
    ]);
  } catch {
    // Bỏ qua nếu bảng SQL chưa tồn tại
  }
}

/**
 * Lưu sự đồng ý nhận thông báo & subscription Web Push (đã mã hóa AES-256-GCM nếu dùng meta fallback).
 */
export async function saveNotificationConsentAndSubscription(
  db: SupabaseClient,
  params: {
    prescriptionId: string;
    timezone: string;
    devicePlatform?: string | null;
    userAgent?: string | null;
    subscription?: {
      endpoint: string;
      p256dh: string;
      auth: string;
    } | null;
  },
): Promise<ReminderConfigMeta | null> {
  const state = await loadReminderState(db, params.prescriptionId);
  if (!state || state.prescriptionStatus === "CANCELLED") return null;

  const tz = normalizeTimeZone(params.timezone);
  const nowIso = new Date().toISOString();

  const nextSubs: StoredPushSubscription[] = [...state.subscriptions];
  if (params.subscription) {
    const idx = nextSubs.findIndex(
      (s) => s.endpoint === params.subscription!.endpoint,
    );
    const record: StoredPushSubscription = {
      endpoint: params.subscription.endpoint,
      p256dh: params.subscription.p256dh,
      auth: params.subscription.auth,
      timezone: tz,
      user_agent: params.userAgent ?? null,
      is_active: true,
      last_notified_at: null,
    };
    if (idx >= 0) nextSubs[idx] = record;
    else nextSubs.push(record);
  }

  const nextConfig: ReminderConfigMeta = {
    ...state.config,
    is_granted: true,
    timezone: tz,
    device_platform: params.devicePlatform ?? state.config.device_platform,
    consented_at: state.config.consented_at ?? nowIso,
    revoked_at: null,
    schedules: state.config.schedules.map((s) => ({
      ...s,
      status:
        s.drugs_summary.length > 0 ? ("ACTIVE" as const) : ("PAUSED" as const),
    })),
  };

  const { data: rx } = await db
    .from("prescriptions")
    .select("safety_report")
    .eq("id", params.prescriptionId)
    .maybeSingle<{ safety_report: unknown }>();

  const nextReport = mergePrescriptionMeta(rx?.safety_report, {
    reminder_config: nextConfig,
    encrypted_push_subs:
      nextSubs.length > 0 ? encryptPushSubscriptions(nextSubs) : null,
  });

  await db
    .from("prescriptions")
    .update({ safety_report: nextReport as unknown as Json })
    .eq("id", params.prescriptionId);

  try {
    const consentUpsert = await db
      .from("notification_consents")
      .upsert(
        {
          prescription_id: params.prescriptionId,
          clinic_id: state.clinicId,
          patient_id: state.patientId,
          channel: "WEB_PUSH",
          is_granted: true,
          timezone: tz,
          device_platform: params.devicePlatform ?? null,
          consented_at: nextConfig.consented_at,
          revoked_at: null,
          updated_at: nowIso,
        },
        { onConflict: "prescription_id,channel" },
      )
      .select("id")
      .maybeSingle<{ id: string }>();

    if (!consentUpsert.error && params.subscription) {
      await db.from("push_subscriptions").upsert(
        {
          consent_id: consentUpsert.data?.id ?? null,
          prescription_id: params.prescriptionId,
          clinic_id: state.clinicId,
          endpoint: params.subscription.endpoint,
          p256dh: params.subscription.p256dh,
          auth: params.subscription.auth,
          timezone: tz,
          user_agent: params.userAgent ?? null,
          is_active: true,
          updated_at: nowIso,
        },
        { onConflict: "prescription_id,endpoint" },
      );
    }

    await db
      .from("medication_reminder_schedules")
      .update({ timezone: tz, updated_at: nowIso })
      .eq("prescription_id", params.prescriptionId);

    for (const s of nextConfig.schedules) {
      await db
        .from("medication_reminder_schedules")
        .upsert(
          {
            prescription_id: params.prescriptionId,
            clinic_id: state.clinicId,
            patient_id: state.patientId,
            period: s.period,
            remind_time: s.remind_time,
            timezone: tz,
            start_date: s.start_date,
            end_date: s.end_date,
            drugs_summary: s.drugs_summary as unknown as Json,
            status: s.status,
            schedule_version: nextConfig.schedule_version,
            last_sent_date: s.last_sent_date,
            updated_at: nowIso,
          },
          { onConflict: "prescription_id,period" },
        );
    }
  } catch {
    // Fallback meta đã lưu thành công
  }

  return nextConfig;
}

export async function revokeNotificationConsent(
  db: SupabaseClient,
  prescriptionId: string,
  endpoint?: string,
): Promise<ReminderConfigMeta | null> {
  const state = await loadReminderState(db, prescriptionId);
  if (!state) return null;

  const nowIso = new Date().toISOString();
  const remainingSubs = endpoint
    ? state.subscriptions.filter((s) => s.endpoint !== endpoint)
    : [];
  const stillGranted = remainingSubs.length > 0 && state.config.is_granted && Boolean(endpoint);

  const nextConfig: ReminderConfigMeta = {
    ...state.config,
    is_granted: stillGranted,
    revoked_at: stillGranted ? state.config.revoked_at : nowIso,
    schedules: state.config.schedules.map((s) => ({
      ...s,
      status:
        state.prescriptionStatus === "CANCELLED"
          ? ("CANCELLED" as const)
          : stillGranted && s.drugs_summary.length > 0
            ? ("ACTIVE" as const)
            : ("PAUSED" as const),
    })),
  };

  const { data: rx } = await db
    .from("prescriptions")
    .select("safety_report")
    .eq("id", prescriptionId)
    .maybeSingle<{ safety_report: unknown }>();

  const nextReport = mergePrescriptionMeta(rx?.safety_report, {
    reminder_config: nextConfig,
    encrypted_push_subs:
      remainingSubs.length > 0
        ? encryptPushSubscriptions(remainingSubs)
        : null,
  });

  await db
    .from("prescriptions")
    .update({ safety_report: nextReport as unknown as Json })
    .eq("id", prescriptionId);

  try {
    if (!stillGranted) {
      await db
        .from("notification_consents")
        .update({ is_granted: false, revoked_at: nowIso, updated_at: nowIso })
        .eq("prescription_id", prescriptionId);
      await db
        .from("medication_reminder_schedules")
        .update({ status: "PAUSED", updated_at: nowIso })
        .eq("prescription_id", prescriptionId)
        .neq("status", "CANCELLED");
    }
    if (endpoint) {
      await db
        .from("push_subscriptions")
        .update({ is_active: false, updated_at: nowIso })
        .eq("prescription_id", prescriptionId)
        .eq("endpoint", endpoint);
    } else {
      await db
        .from("push_subscriptions")
        .update({ is_active: false, updated_at: nowIso })
        .eq("prescription_id", prescriptionId);
    }
  } catch {
    // Fallback meta đã xử lý
  }

  return nextConfig;
}

export async function markScheduleSentDate(
  db: SupabaseClient,
  prescriptionId: string,
  period: DosePeriod,
  localDate: string,
  expiredEndpoints: string[] = [],
): Promise<void> {
  const { data: rx } = await db
    .from("prescriptions")
    .select("safety_report")
    .eq("id", prescriptionId)
    .maybeSingle<{ safety_report: unknown }>();
  if (!rx) return;

  const meta = extractPrescriptionMeta(rx.safety_report);
  const rawMeta =
    rx.safety_report &&
    typeof rx.safety_report === "object" &&
    (rx.safety_report as Record<string, unknown>).prescription_meta &&
    typeof (rx.safety_report as Record<string, unknown>).prescription_meta ===
      "object"
      ? ((rx.safety_report as Record<string, unknown>)
          .prescription_meta as Record<string, unknown>)
      : {};

  const currentConfig = meta.reminder_config;
  const expiredSet = new Set(expiredEndpoints);
  const nextSubs = decryptPushSubscriptions(rawMeta.encrypted_push_subs).filter(
    (s) => !expiredSet.has(s.endpoint),
  );

  if (currentConfig) {
    const nextConfig: ReminderConfigMeta = {
      ...currentConfig,
      schedules: currentConfig.schedules.map((s) =>
        s.period === period ? { ...s, last_sent_date: localDate } : s,
      ),
    };
    const nextReport = mergePrescriptionMeta(rx.safety_report, {
      reminder_config: nextConfig,
      encrypted_push_subs:
        nextSubs.length > 0 ? encryptPushSubscriptions(nextSubs) : null,
    });
    await db
      .from("prescriptions")
      .update({ safety_report: nextReport as unknown as Json })
      .eq("id", prescriptionId);
  }

  try {
    await db
      .from("medication_reminder_schedules")
      .update({ last_sent_date: localDate, updated_at: new Date().toISOString() })
      .eq("prescription_id", prescriptionId)
      .eq("period", period);
    for (const ep of expiredEndpoints) {
      await db
        .from("push_subscriptions")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("prescription_id", prescriptionId)
        .eq("endpoint", ep);
    }
  } catch {
    // Bỏ qua nếu chưa migrate bảng SQL
  }
}
