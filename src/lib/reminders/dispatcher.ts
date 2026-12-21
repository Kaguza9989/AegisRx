import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";

import type { DosePeriod } from "@/lib/prescription-meta";
import { isMissingSchemaError } from "@/lib/schema-compat";
import { createPushActionToken } from "@/lib/security/pillbox-access";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  loadReminderState,
  markScheduleSentDate,
} from "./schedule-store";
import {
  addDaysToDateString,
  getLocalClockInTimeZone,
  parseTimeToMinutes,
} from "./timezone";
import {
  sendWebPushNotification,
  type PushPayloadData,
} from "./web-push-server";

const PERIOD_LABELS: Record<DosePeriod, string> = {
  MORNING: "Buổi sáng",
  NOON: "Buổi trưa",
  EVENING: "Buổi tối",
};

export interface DispatchReminderResult {
  checkedPrescriptions: number;
  sentNotifications: number;
  skippedAlreadyTaken: number;
  skippedNotDue: number;
  skippedCancelledOrInactive: number;
  autoMarkedMissed: number;
  expiredSubscriptionsDisabled: number;
  errors: string[];
}

export interface EvaluatedScheduleDecision {
  shouldSend: boolean;
  shouldMarkMissed: boolean;
  reason:
    | "DUE_NOW"
    | "ALREADY_SENT_TODAY"
    | "ALREADY_TAKEN"
    | "OUT_OF_COURSE"
    | "NOT_ACTIVE"
    | "BEFORE_TIME"
    | "OVERDUE_MISSED";
  localDate: string;
  localTime: string;
}

/**
 * Hàm thuần xác định (không I/O) giúp kiểm thử chính xác mọi múi giờ & kịch bản sửa/hủy đơn.
 */
export function evaluateReminderDueDecision(params: {
  now: Date;
  timezone: string;
  prescriptionStatus: "DRAFT" | "DISPENSED" | "CANCELLED";
  consentGranted: boolean;
  scheduleStatus: "ACTIVE" | "PAUSED" | "CANCELLED";
  remindTime: string;
  startDate: string;
  endDate: string;
  lastSentDate: string | null;
  todayDoseLog: { taken: boolean } | null;
  dueWindowMinutes?: number;
  missedAfterMinutes?: number;
}): EvaluatedScheduleDecision {
  const clock = getLocalClockInTimeZone(params.now, params.timezone);

  if (
    params.prescriptionStatus === "CANCELLED" ||
    params.scheduleStatus !== "ACTIVE" ||
    !params.consentGranted
  ) {
    return {
      shouldSend: false,
      shouldMarkMissed: false,
      reason: "NOT_ACTIVE",
      localDate: clock.localDate,
      localTime: clock.localTime,
    };
  }

  if (clock.localDate < params.startDate || clock.localDate > params.endDate) {
    return {
      shouldSend: false,
      shouldMarkMissed: false,
      reason: "OUT_OF_COURSE",
      localDate: clock.localDate,
      localTime: clock.localTime,
    };
  }

  if (params.todayDoseLog?.taken === true) {
    return {
      shouldSend: false,
      shouldMarkMissed: false,
      reason: "ALREADY_TAKEN",
      localDate: clock.localDate,
      localTime: clock.localTime,
    };
  }

  const remindMinutes = parseTimeToMinutes(params.remindTime) ?? 7 * 60;
  const dueWindow = params.dueWindowMinutes ?? 30;
  const missedAfter = params.missedAfterMinutes ?? 180;

  if (clock.totalMinutes < remindMinutes) {
    return {
      shouldSend: false,
      shouldMarkMissed: false,
      reason: "BEFORE_TIME",
      localDate: clock.localDate,
      localTime: clock.localTime,
    };
  }

  if (clock.totalMinutes >= remindMinutes + missedAfter) {
    return {
      shouldSend: false,
      shouldMarkMissed: params.todayDoseLog === null,
      reason: "OVERDUE_MISSED",
      localDate: clock.localDate,
      localTime: clock.localTime,
    };
  }

  if (params.lastSentDate === clock.localDate) {
    return {
      shouldSend: false,
      shouldMarkMissed: false,
      reason: "ALREADY_SENT_TODAY",
      localDate: clock.localDate,
      localTime: clock.localTime,
    };
  }

  if (clock.totalMinutes <= remindMinutes + dueWindow) {
    return {
      shouldSend: true,
      shouldMarkMissed: false,
      reason: "DUE_NOW",
      localDate: clock.localDate,
      localTime: clock.localTime,
    };
  }

  return {
    shouldSend: false,
    shouldMarkMissed: false,
    reason: "BEFORE_TIME",
    localDate: clock.localDate,
    localTime: clock.localTime,
  };
}

/**
 * Ghi nhận bản ghi "Bỏ lỡ" (`taken = false`, `status = 'MISSED'`) vào `prescription_dose_logs`.
 */
export async function recordMissedDoseLog(
  db: SupabaseClient,
  params: {
    prescriptionId: string;
    shareToken: string;
    doseDate: string;
    period: DosePeriod;
    note?: string;
    source?: "AUTO_MISSED" | "PATIENT_WEB";
  },
): Promise<boolean> {
  const nowIso = new Date().toISOString();
  const fullRow = {
    prescription_id: params.prescriptionId,
    share_token: params.shareToken,
    dose_date: params.doseDate,
    period: params.period,
    taken: false,
    status: "MISSED",
    source: params.source ?? "AUTO_MISSED",
    note: params.note ?? "Quá giờ nhắc nhưng chưa xác nhận đã uống",
    taken_at: nowIso,
    updated_at: nowIso,
  };

  let res = await db
    .from("prescription_dose_logs")
    .upsert(fullRow, { onConflict: "prescription_id,dose_date,period" });
  if (res.error && isMissingSchemaError(res.error)) {
    res = await db
      .from("prescription_dose_logs")
      .upsert(
        {
          prescription_id: params.prescriptionId,
          share_token: params.shareToken,
          dose_date: params.doseDate,
          period: params.period,
          taken: false,
          taken_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "prescription_id,dose_date,period" },
      );
  }
  return !res.error;
}

export async function dispatchDueMedicationReminders(params: {
  db: SupabaseClient;
  now?: Date;
  prescriptionId?: string;
  clinicId?: string;
  dryRun?: boolean;
}): Promise<DispatchReminderResult> {
  const now = params.now ?? new Date();
  const result: DispatchReminderResult = {
    checkedPrescriptions: 0,
    sentNotifications: 0,
    skippedAlreadyTaken: 0,
    skippedNotDue: 0,
    skippedCancelledOrInactive: 0,
    autoMarkedMissed: 0,
    expiredSubscriptionsDisabled: 0,
    errors: [],
  };

  let query = params.db
    .from("prescriptions")
    .select("id")
    .eq("status", "DISPENSED")
    .order("created_at", { ascending: false })
    .limit(100);

  if (params.prescriptionId) {
    query = query.eq("id", params.prescriptionId);
  }
  if (params.clinicId) {
    query = query.eq("clinic_id", params.clinicId);
  }

  const { data: rxRows, error } = await query;
  if (error || !rxRows) {
    if (error) result.errors.push(error.message);
    return result;
  }

  for (const row of rxRows as Array<{ id: string }>) {
    result.checkedPrescriptions += 1;
    const state = await loadReminderState(params.db, row.id);
    if (!state || !state.shareToken) {
      result.skippedCancelledOrInactive += 1;
      continue;
    }

    if (
      state.prescriptionStatus === "CANCELLED" ||
      !state.config.is_granted ||
      state.config.schedules.length === 0
    ) {
      result.skippedCancelledOrInactive += 1;
      continue;
    }

    const clock = getLocalClockInTimeZone(now, state.config.timezone);
    const { data: logRows } = await params.db
      .from("prescription_dose_logs")
      .select("dose_date, period, taken")
      .eq("prescription_id", row.id)
      .gte("dose_date", addDaysToDateString(clock.localDate, -2));

    const logMap = new Map<string, { taken: boolean }>();
    for (const lr of (logRows ?? []) as Array<{
      dose_date: string;
      period: DosePeriod;
      taken: boolean;
    }>) {
      logMap.set(`${lr.dose_date}:${lr.period}`, { taken: Boolean(lr.taken) });
    }

    for (const sched of state.config.schedules) {
      const decision = evaluateReminderDueDecision({
        now,
        timezone: state.config.timezone,
        prescriptionStatus: state.prescriptionStatus,
        consentGranted: state.config.is_granted,
        scheduleStatus: sched.status,
        remindTime: sched.remind_time,
        startDate: sched.start_date,
        endDate: sched.end_date,
        lastSentDate: sched.last_sent_date,
        todayDoseLog: logMap.get(`${clock.localDate}:${sched.period}`) ?? null,
      });

      if (decision.shouldMarkMissed) {
        if (!params.dryRun) {
          const ok = await recordMissedDoseLog(params.db, {
            prescriptionId: row.id,
            shareToken: state.shareToken,
            doseDate: clock.localDate,
            period: sched.period,
            source: "AUTO_MISSED",
          });
          if (ok) result.autoMarkedMissed += 1;
        } else {
          result.autoMarkedMissed += 1;
        }
        continue;
      }

      if (decision.reason === "ALREADY_TAKEN") {
        result.skippedAlreadyTaken += 1;
        continue;
      }
      if (!decision.shouldSend) {
        if (decision.reason === "NOT_ACTIVE" || decision.reason === "OUT_OF_COURSE") {
          result.skippedCancelledOrInactive += 1;
        } else {
          result.skippedNotDue += 1;
        }
        continue;
      }

      // Đã đến giờ gửi thông báo
      if (state.subscriptions.length === 0) {
        result.skippedCancelledOrInactive += 1;
        continue;
      }

      const drugNames = sched.drugs_summary
        .map((d) => `${d.brand_name} (${d.dose_text})`)
        .join(", ");
      const actionToken = createPushActionToken(
        state.shareToken,
        clock.localDate,
        sched.period,
      );

      const payload: PushPayloadData = {
        title: `Đã đến giờ uống thuốc ${PERIOD_LABELS[sched.period]} (${sched.remind_time})`,
        body: drugNames
          ? `Cần uống: ${drugNames}. Bấm "Đã uống" ngay trên thông báo hoặc mở Sổ thuốc.`
          : "Mở Sổ thuốc để xem lịch uống và bấm Đã uống.",
        url: `/p/${state.shareToken}`,
        tag: `aegisrx-${row.id}-${clock.localDate}-${sched.period}`,
        shareToken: state.shareToken,
        period: sched.period,
        doseDate: clock.localDate,
        actionToken,
      };

      if (params.dryRun) {
        result.sentNotifications += state.subscriptions.length;
        continue;
      }

      const expiredEndpoints: string[] = [];
      let deliveredAny = false;

      for (const sub of state.subscriptions) {
        const res = await sendWebPushNotification(sub, payload);
        if (res.ok) {
          deliveredAny = true;
          result.sentNotifications += 1;
        } else if (res.expired) {
          expiredEndpoints.push(sub.endpoint);
          result.expiredSubscriptionsDisabled += 1;
        } else if (res.error) {
          result.errors.push(res.error);
        }
      }

      if (deliveredAny || expiredEndpoints.length > 0) {
        await markScheduleSentDate(
          params.db,
          row.id,
          sched.period,
          clock.localDate,
          expiredEndpoints,
        );
      }
    }
  }

  return result;
}

const SWEEP_THROTTLE_MS = 60 * 1000;
let lastOpportunisticSweepMs = 0;

/**
 * Kích hoạt quét gửi thông báo nhắc uống thuốc đến hạn ở nền bằng `after()`
 * (có throttle 60 giây/lần trên mỗi instance để không làm chậm trang).
 */
export function triggerOpportunisticReminderSweep(): void {
  const nowMs = Date.now();
  if (nowMs - lastOpportunisticSweepMs < SWEEP_THROTTLE_MS) {
    return;
  }
  lastOpportunisticSweepMs = nowMs;

  try {
    after(async () => {
      try {
        const admin = createAdminClient();
        await dispatchDueMedicationReminders({ db: admin, now: new Date() });
      } catch {
        // Không làm ảnh hưởng request chính nếu quét nền gặp lỗi tạm thời
      }
    });
  } catch {
    // Bỏ qua nếu gọi ngoài ngữ cảnh Next.js request
  }
}
