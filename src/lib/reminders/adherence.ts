import type { DoseCheckinRecord, DosePeriod } from "@/lib/prescription-meta";
import type {
  AdherenceDayEntry,
  DoseLogSource,
  PrescriptionAdherenceSummary,
} from "@/lib/types";

import {
  addDaysToDateString,
  formatUtcIsoToLocalDate,
  getLocalClockInTimeZone,
  normalizeTimeZone,
  parseTimeToMinutes,
} from "./timezone";

export const DEFAULT_PERIOD_TIMES: Record<DosePeriod, string> = {
  MORNING: "07:00",
  NOON: "12:00",
  EVENING: "19:00",
};

export interface ComputeAdherenceParams {
  prescriptionId: string;
  prescriptionStatus: "DRAFT" | "DISPENSED" | "CANCELLED";
  createdAtIso: string;
  dispensedAtIso: string | null;
  daysSupply: number;
  activePeriods: DosePeriod[];
  periodTimes?: Partial<Record<DosePeriod, string>>;
  checkins: Record<string, DoseCheckinRecord>;
  timezone?: string;
  consentGranted?: boolean;
  scheduleStatus?: "ACTIVE" | "PAUSED" | "CANCELLED" | "NONE";
  scheduleVersion?: number;
  now?: Date;
  windowDays?: number;
}

export function computePrescriptionAdherenceSummary(
  params: ComputeAdherenceParams,
): PrescriptionAdherenceSummary {
  const timeZone = normalizeTimeZone(params.timezone);
  const now = params.now ?? new Date();
  const clock = getLocalClockInTimeZone(now, timeZone);
  const todayStr = clock.localDate;
  const windowDays = Math.max(1, Math.min(30, params.windowDays ?? 7));

  const startDate =
    formatUtcIsoToLocalDate(
      params.dispensedAtIso ?? params.createdAtIso,
      timeZone,
    ) || todayStr;
  const courseDays = Math.max(1, Math.round(params.daysSupply || 1));
  const endDate = addDaysToDateString(startDate, courseDays - 1);

  const periods: DosePeriod[] =
    params.activePeriods.length > 0 ? params.activePeriods : [];
  const effectiveScheduleStatus: PrescriptionAdherenceSummary["schedule_status"] =
    params.prescriptionStatus === "CANCELLED"
      ? "CANCELLED"
      : params.scheduleStatus ??
        (params.consentGranted ? "ACTIVE" : periods.length > 0 ? "PAUSED" : "NONE");

  const entries: AdherenceDayEntry[] = [];
  let takenSlots = 0;
  let missedSlots = 0;
  let pendingTodaySlots = 0;

  if (params.prescriptionStatus !== "CANCELLED" && periods.length > 0) {
    for (let i = windowDays - 1; i >= 0; i -= 1) {
      const dateStr = addDaysToDateString(todayStr, -i);
      if (dateStr < startDate || dateStr > endDate) continue;

      const isToday = dateStr === todayStr;

      for (const period of periods) {
        const key = `${dateStr}:${period}`;
        const rec = params.checkins[key] as
          | (DoseCheckinRecord & { note?: string; source?: DoseLogSource })
          | undefined;

        const remindTime =
          params.periodTimes?.[period] ?? DEFAULT_PERIOD_TIMES[period];
        const remindMin = parseTimeToMinutes(remindTime) ?? 7 * 60;

        if (rec) {
          if (rec.taken) {
            takenSlots += 1;
            entries.push({
              date: dateStr,
              period,
              status: "TAKEN",
              recorded_at: rec.taken_at ?? null,
              note: rec.note ?? "",
              source: rec.source ?? "PATIENT_WEB",
            });
          } else {
            missedSlots += 1;
            entries.push({
              date: dateStr,
              period,
              status: "MISSED",
              recorded_at: rec.taken_at ?? null,
              note: rec.note ?? "",
              source: rec.source ?? "PATIENT_WEB",
            });
          }
          continue;
        }

        // Không có bản ghi log
        if (isToday) {
          // Cữ hôm nay: quá giờ nhắc >= 180 phút thì coi là bỏ lỡ, ngược lại đang chờ uống
          if (clock.totalMinutes >= remindMin + 180) {
            missedSlots += 1;
            entries.push({
              date: dateStr,
              period,
              status: "MISSED",
              recorded_at: null,
              note: "Quá giờ nhắc nhưng chưa xác nhận đã uống",
              source: "AUTO_MISSED",
            });
          } else {
            pendingTodaySlots += 1;
            entries.push({
              date: dateStr,
              period,
              status: "PENDING",
              recorded_at: null,
              note: `Chờ đến giờ nhắc (${remindTime})`,
            });
          }
        } else {
          // Ngày trước đã qua mà chưa bấm uống -> ghi nhận bỏ lỡ
          missedSlots += 1;
          entries.push({
            date: dateStr,
            period,
            status: "MISSED",
            recorded_at: null,
            note: "Chưa ghi nhận đã uống trong ngày",
            source: "AUTO_MISSED",
          });
        }
      }
    }
  }

  const expectedSlots = takenSlots + missedSlots;
  const adherencePercent =
    expectedSlots > 0 ? Math.round((takenSlots / expectedSlots) * 100) : null;

  // Mới nhất lên đầu
  entries.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    const weight: Record<DosePeriod, number> = {
      EVENING: 2,
      NOON: 1,
      MORNING: 0,
    };
    return weight[b.period] - weight[a.period];
  });

  return {
    prescription_id: params.prescriptionId,
    expected_slots: expectedSlots,
    taken_slots: takenSlots,
    missed_slots: missedSlots,
    pending_today_slots: pendingTodaySlots,
    adherence_percent: adherencePercent,
    consent_granted: Boolean(params.consentGranted) && params.prescriptionStatus !== "CANCELLED",
    schedule_status: effectiveScheduleStatus,
    timezone: timeZone,
    schedule_version: params.scheduleVersion ?? 1,
    active_periods: periods,
    entries,
  };
}
