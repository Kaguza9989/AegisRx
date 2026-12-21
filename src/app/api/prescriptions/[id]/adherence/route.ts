import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext } from "@/lib/db-server";
import {
  extractPrescriptionMeta,
  getCheckinKey,
  type DoseCheckinRecord,
  type DosePeriod,
} from "@/lib/prescription-meta";
import { computePrescriptionAdherenceSummary } from "@/lib/reminders/adherence";
import { loadReminderState } from "@/lib/reminders/schedule-store";
import { isMissingSchemaError } from "@/lib/schema-compat";
import type { Prescription, PrescriptionItem } from "@/lib/types";

const idSchema = z.uuid({ error: "Mã đơn thuốc không hợp lệ" });

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Vui lòng đăng nhập lại." }, { status: 401 });
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError }, { status: 503 });
  }

  const { id } = await context.params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) {
    return NextResponse.json({ error: "Mã đơn thuốc không hợp lệ." }, { status: 400 });
  }

  const { data: rx, error: rxErr } = await ctx.db
    .from("prescriptions")
    .select(
      "id, clinic_id, patient_id, code, status, created_at, dispensed_at, safety_report, schedule_plan",
    )
    .eq("id", parsed.data)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<
      Pick<
        Prescription,
        | "id"
        | "clinic_id"
        | "patient_id"
        | "code"
        | "status"
        | "created_at"
        | "dispensed_at"
        | "safety_report"
        | "schedule_plan"
      >
    >();

  if (rxErr || !rx) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn thuốc thuộc phòng khám hiện tại." },
      { status: 404 },
    );
  }

  const [itemsRes, logsRes, reminderState] = await Promise.all([
    ctx.db
      .from("prescription_items")
      .select("drug_id, dose_units_per_take, doses_per_day, days_supply")
      .eq("prescription_id", rx.id),
    ctx.db
      .from("prescription_dose_logs")
      .select("dose_date, period, taken, taken_at")
      .eq("prescription_id", rx.id),
    loadReminderState(ctx.db, rx.id),
  ]);

  const items = (itemsRes.data ?? []) as Pick<
    PrescriptionItem,
    "drug_id" | "dose_units_per_take" | "doses_per_day" | "days_supply"
  >[];
  const daysSupply = Math.max(
    1,
    ...items.map((i) => Number(i.days_supply) || 1),
  );

  const meta = extractPrescriptionMeta(rx.safety_report);
  const checkins: Record<string, DoseCheckinRecord> = {
    ...(meta.dose_checkins ?? {}),
  };

  if (!logsRes.error && Array.isArray(logsRes.data)) {
    for (const row of logsRes.data as Array<{
      dose_date: string;
      period: DosePeriod;
      taken: boolean;
      taken_at: string;
    }>) {
      if (!row.dose_date || !row.period) continue;
      const key = getCheckinKey(row.dose_date, row.period);
      const existing = checkins[key];
      if (!existing || Date.parse(row.taken_at) >= Date.parse(existing.taken_at)) {
        checkins[key] = {
          taken: Boolean(row.taken),
          taken_at: row.taken_at,
          source: existing?.source ?? "PATIENT_WEB",
          note: existing?.note ?? "",
        };
      }
    }
  } else if (logsRes.error && !isMissingSchemaError(logsRes.error)) {
    void logsRes.error;
  }

  const activePeriods: DosePeriod[] = [];
  const periodTimes: Partial<Record<DosePeriod, string>> = {};
  if (reminderState && reminderState.config.schedules.length > 0) {
    for (const s of reminderState.config.schedules) {
      if (s.drugs_summary.length > 0 && s.status !== "CANCELLED") {
        activePeriods.push(s.period);
        periodTimes[s.period] = s.remind_time;
      }
    }
  }
  if (activePeriods.length === 0) {
    const maxPerDay = Math.max(
      1,
      ...items.map((i) => Number(i.doses_per_day) || 1),
    );
    if (maxPerDay >= 1) activePeriods.push("MORNING");
    if (maxPerDay >= 3) activePeriods.push("NOON");
    if (maxPerDay >= 2) activePeriods.push("EVENING");
  }

  const summary = computePrescriptionAdherenceSummary({
    prescriptionId: rx.id,
    prescriptionStatus: rx.status,
    createdAtIso: rx.created_at,
    dispensedAtIso: rx.dispensed_at,
    daysSupply,
    activePeriods,
    periodTimes,
    checkins,
    timezone: reminderState?.config.timezone,
    consentGranted: reminderState?.config.is_granted,
    scheduleStatus:
      rx.status === "CANCELLED"
        ? "CANCELLED"
        : reminderState?.config.is_granted
          ? "ACTIVE"
          : "PAUSED",
    scheduleVersion: reminderState?.config.schedule_version ?? 1,
    windowDays: 14,
  });

  return NextResponse.json({
    code: rx.code,
    prescription_status: rx.status,
    reminder_config: reminderState?.config ?? null,
    adherence: summary,
  });
}
