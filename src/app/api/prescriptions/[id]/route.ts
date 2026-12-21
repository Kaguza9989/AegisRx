import { NextResponse } from "next/server";
import { z } from "zod";

import { loadClinicalReferenceBundle } from "@/lib/clinical/clinical-data";
import { evaluatePrescriptionSafety } from "@/lib/clinical/safety-engine";
import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import {
  mergePrescriptionMeta,
  sanitizeSafetyReportForClient,
} from "@/lib/prescription-meta";
import { syncReminderSchedulesForPrescription } from "@/lib/reminders/schedule-store";
import { appendAuditLog } from "@/lib/security/crypto";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type Json,
  type Patient,
  type Prescription,
  type PrescriptionItem,
  type SafetyStatus,
} from "@/lib/types";

const idSchema = z.uuid({ error: "Mã đơn thuốc không hợp lệ" });

const updateItemSchema = z.object({
  id: z.uuid().optional(),
  drug_id: z.uuid(),
  dose_units_per_take: z.coerce.number().gt(0).max(20),
  doses_per_day: z.coerce.number().int().min(1).max(4),
  days_supply: z.coerce.number().int().min(1).max(90),
});

const updatePrescriptionSchema = z.object({
  diagnosis_note: z.string().trim().min(3).max(500).optional(),
  counseling_note: z.string().trim().max(2000).optional(),
  follow_up_date: z
    .preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : v ?? null),
      z
        .string()
        .trim()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable(),
    )
    .optional(),
  override_reason: z.string().trim().max(500).optional(),
  responsibility_confirmed: z.boolean().optional(),
  items: z.array(updateItemSchema).min(1).max(20).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Vui lòng đăng nhập lại." }, { status: 401 });
  }

  const { id } = await context.params;
  const idParsed = idSchema.safeParse(id);
  if (!idParsed.success) {
    return NextResponse.json({ error: "Mã đơn thuốc không hợp lệ." }, { status: 400 });
  }

  const { data: rx } = await ctx.db
    .from("prescriptions")
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .eq("id", idParsed.data)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<Prescription>();

  if (!rx) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn thuốc thuộc phòng khám hiện tại." },
      { status: 404 },
    );
  }

  const { data: items } = await ctx.db
    .from("prescription_items")
    .select(
      "id, prescription_id, drug_id, quantity, dose_units_per_take, doses_per_day, days_supply, unit_price, allocated_batches",
    )
    .eq("prescription_id", rx.id);

  const drugIds = Array.from(
    new Set(((items ?? []) as PrescriptionItem[]).map((i) => i.drug_id)),
  );
  let drugMap = new Map<string, { brand_name: string; unit: string; code: string }>();
  if (drugIds.length > 0) {
    const drugsRes = await ctx.db
      .from("drugs")
      .select("id, brand_name, unit, code")
      .in("id", drugIds);
    drugMap = new Map(
      ((drugsRes.data ?? []) as Array<{ id: string; brand_name: string; unit: string; code: string }>).map(
        (d) => [d.id, d],
      ),
    );
  }

  return NextResponse.json({
    prescription: {
      ...rx,
      safety_report: sanitizeSafetyReportForClient(rx.safety_report),
    },
    items: ((items ?? []) as PrescriptionItem[]).map((i) => ({
      ...i,
      brand_name: drugMap.get(i.drug_id)?.brand_name ?? "Thuốc",
      unit: drugMap.get(i.drug_id)?.unit ?? "viên",
      drug_code: drugMap.get(i.drug_id)?.code ?? "",
    })),
  });
}

export async function PATCH(
  request: Request,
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
  const idParsed = idSchema.safeParse(id);
  if (!idParsed.success) {
    return NextResponse.json({ error: "Mã đơn thuốc không hợp lệ." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không đúng định dạng JSON." },
      { status: 400 },
    );
  }

  const parsed = updatePrescriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Thông tin sửa đơn chưa hợp lệ.",
      },
      { status: 400 },
    );
  }

  const { data: rx } = await ctx.db
    .from("prescriptions")
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .eq("id", idParsed.data)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<Prescription>();

  if (!rx) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn thuốc thuộc phòng khám hiện tại." },
      { status: 404 },
    );
  }
  if (rx.status === "CANCELLED") {
    return NextResponse.json(
      { error: "Đơn thuốc đã hủy nên không thể chỉnh sửa." },
      { status: 409 },
    );
  }

  const [patientRes, currentItemsRes, bundle] = await Promise.all([
    ctx.db
      .from("patients")
      .select(
        "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
      )
      .eq("id", rx.patient_id)
      .maybeSingle<Patient>(),
    ctx.db
      .from("prescription_items")
      .select(
        "id, prescription_id, drug_id, quantity, dose_units_per_take, doses_per_day, days_supply, unit_price, allocated_batches",
      )
      .eq("prescription_id", rx.id),
    loadClinicalReferenceBundle(ctx.db, ctx.clinic.id),
  ]);

  if (!patientRes.data) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ bệnh nhân của đơn thuốc." },
      { status: 404 },
    );
  }

  const existingItems = (currentItemsRes.data ?? []) as PrescriptionItem[];
  const nextItemsInput =
    parsed.data.items ??
    existingItems.map((i) => ({
      id: i.id,
      drug_id: i.drug_id,
      dose_units_per_take: Number(i.dose_units_per_take),
      doses_per_day: Number(i.doses_per_day),
      days_supply: Number(i.days_supply),
    }));

  const { currentYear } = getVietnamTodayInfo();
  const evaluation = evaluatePrescriptionSafety({
    patient: patientRes.data,
    items: nextItemsInput.map((i) => ({
      drug_id: i.drug_id,
      dose_units_per_take: i.dose_units_per_take,
      doses_per_day: i.doses_per_day,
      days_supply: i.days_supply,
    })),
    drugs: bundle.drugs,
    ingredients: bundle.ingredients,
    drugIngredients: bundle.drugIngredients,
    interactions: bundle.interactions,
    currentYear,
  });

  const hasWarning = evaluation.safety_report.overall_status !== "SAFE";
  const effectiveOverrideReason =
    parsed.data.override_reason ?? rx.override_reason ?? "";
  if (hasWarning && effectiveOverrideReason.trim().length < 10) {
    return NextResponse.json(
      {
        error:
          "Thay đổi liều dùng phát sinh cảnh báo an toàn. Vui lòng nhập lý do chuyên môn (≥ 10 ký tự).",
        safety_report: evaluation.safety_report,
      },
      { status: 400 },
    );
  }

  const safetyStatus: SafetyStatus =
    evaluation.safety_report.overall_status === "CRITICAL"
      ? "CRITICAL_OVERRIDE"
      : evaluation.safety_report.overall_status === "WARNING"
        ? "WARNING"
        : "SAFE";

  // Cập nhật các dòng thuốc (không tự động sửa inventory_batches)
  if (parsed.data.items) {
    for (const item of parsed.data.items) {
      const targetRow = existingItems.find(
        (ei) => (item.id && ei.id === item.id) || ei.drug_id === item.drug_id,
      );
      if (targetRow) {
        await ctx.db
          .from("prescription_items")
          .update({
            dose_units_per_take: item.dose_units_per_take,
            doses_per_day: item.doses_per_day,
            days_supply: item.days_supply,
          })
          .eq("id", targetRow.id)
          .eq("prescription_id", rx.id);
      }
    }
  }

  // Giữ nguyên metadata cũ (như reminder_config, encrypted_push_subs, dose_checkins)
  const existingRawMeta =
    rx.safety_report &&
    typeof rx.safety_report === "object" &&
    (rx.safety_report as Record<string, unknown>).prescription_meta &&
    typeof (rx.safety_report as Record<string, unknown>).prescription_meta ===
      "object"
      ? ((rx.safety_report as Record<string, unknown>)
          .prescription_meta as Record<string, unknown>)
      : {};

  const nowIso = new Date().toISOString();
  const nextSafetyReport = mergePrescriptionMeta(
    {
      ...evaluation.safety_report,
      prescription_meta: existingRawMeta,
    },
    {
      follow_up_date:
        parsed.data.follow_up_date !== undefined
          ? parsed.data.follow_up_date
          : undefined,
      updated_at: nowIso,
    },
  );

  const updateFields: Record<string, unknown> = {
    safety_status: safetyStatus,
    safety_report: nextSafetyReport as unknown as Json,
    schedule_plan: evaluation.schedule_plan as unknown as Json,
  };
  if (parsed.data.diagnosis_note !== undefined) {
    updateFields.diagnosis_note = parsed.data.diagnosis_note;
  }
  if (parsed.data.counseling_note !== undefined) {
    updateFields.counseling_note = parsed.data.counseling_note;
  }
  if (parsed.data.override_reason !== undefined) {
    updateFields.override_reason = hasWarning
      ? parsed.data.override_reason.trim()
      : null;
  }

  await ctx.db
    .from("prescriptions")
    .update(updateFields)
    .eq("id", rx.id)
    .eq("clinic_id", ctx.clinic.id);

  // Tự động đồng bộ lại lịch nhắc uống thuốc theo đơn vừa sửa
  const reminderConfig = await syncReminderSchedulesForPrescription(
    ctx.db,
    rx.id,
    { bumpVersion: true, preserveConsent: true },
  );

  const { data: updatedRx } = await ctx.db
    .from("prescriptions")
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .eq("id", rx.id)
    .eq("clinic_id", ctx.clinic.id)
    .single<Prescription>();

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "PRESCRIPTION_UPDATED",
      "prescriptions",
      rx.id,
      {
        code: rx.code,
        safety_status: safetyStatus,
        schedule_version: reminderConfig?.schedule_version ?? 1,
        active_periods: (reminderConfig?.schedules ?? [])
          .filter((s) => s.drugs_summary.length > 0 && s.status !== "CANCELLED")
          .map((s) => s.period),
      },
    );
  } catch {
    // ignore
  }

  return NextResponse.json({
    ok: true,
    prescription: updatedRx
      ? {
          ...updatedRx,
          safety_report: sanitizeSafetyReportForClient(updatedRx.safety_report),
        }
      : null,
    reminder_config: reminderConfig,
  });
}
