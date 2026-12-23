import { NextResponse } from "next/server";
import { z } from "zod";

import { loadUnifiedMedicationList } from "@/lib/clinical/unified-medications";
import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";
import type { Drug } from "@/lib/types";

const addOutsideMedSchema = z.object({
  action: z.literal("ADD_OUTSIDE"),
  drugId: z.string().uuid().nullable().optional(),
  customDrugName: z.string().trim().min(2, "Vui lòng nhập tên thuốc mua ngoài").max(160),
  doseUnitsPerTake: z.coerce.number().gt(0).max(20).default(1),
  dosesPerDay: z.coerce.number().int().min(1).max(6).default(2),
  sourceLabel: z
    .string()
    .trim()
    .min(2)
    .max(140)
    .default("Thuốc mua ngoài / toa tuyến khác"),
});

const toggleStatusSchema = z.object({
  action: z.enum(["DISCONTINUE", "REACTIVATE"]),
  recordId: z.string().uuid().nullable().optional(),
  prescriptionItemId: z.string().uuid().nullable().optional(),
  prescriptionId: z.string().uuid().nullable().optional(),
  drugId: z.string().uuid().nullable().optional(),
  drugName: z.string().trim().min(1).max(160),
  doseUnitsPerTake: z.coerce.number().gt(0).max(20).default(1),
  dosesPerDay: z.coerce.number().int().min(1).max(6).default(2),
  reason: z.string().trim().max(240).default("Đã ngưng theo chỉ định bác sĩ"),
});

const postUnifiedMedSchema = z.discriminatedUnion("action", [
  addOutsideMedSchema,
  toggleStatusSchema,
]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError }, { status: 503 });
  }

  const { id: patientId } = await context.params;
  const result = await loadUnifiedMedicationList(
    ctx.db,
    ctx.clinic.id,
    patientId,
  );
  return NextResponse.json({ ok: true, ...result });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError }, { status: 503 });
  }

  const { id: patientId } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu không đúng định dạng JSON." },
      { status: 400 },
    );
  }

  const parsed = postUnifiedMedSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Thông tin cập nhật Danh sách thuốc hợp nhất chưa hợp lệ.",
      },
      { status: 400 },
    );
  }

  const payload = parsed.data;
  const nowIso = new Date().toISOString();

  if (payload.action === "ADD_OUTSIDE") {
    let resolvedName = payload.customDrugName;
    if (payload.drugId) {
      const { data: matchedDrug } = await ctx.db
        .from("drugs")
        .select("id, brand_name")
        .eq("id", payload.drugId)
        .maybeSingle<Pick<Drug, "id" | "brand_name">>();
      if (matchedDrug) {
        resolvedName = matchedDrug.brand_name;
      }
    }

    const { error } = await ctx.db.from("patient_medication_records").insert({
      clinic_id: ctx.clinic.id,
      patient_id: patientId,
      source_type: "OUTSIDE",
      drug_id: payload.drugId ?? null,
      custom_drug_name: resolvedName,
      dose_units_per_take: payload.doseUnitsPerTake,
      doses_per_day: payload.dosesPerDay,
      source_label: payload.sourceLabel,
      status: "ACTIVE",
      started_at: nowIso,
      updated_at: nowIso,
    });

    if (error) {
      return NextResponse.json(
        { error: `Không thể thêm thuốc mua ngoài: ${error.message}` },
        { status: 500 },
      );
    }

    try {
      await appendAuditLog(
        ctx.clinic.id,
        ctx.userEmail,
        "UNIFIED_MED_OUTSIDE_ADDED",
        "patients",
        patientId,
        {
          drug_name: resolvedName,
          drug_id: payload.drugId ?? null,
          dose_units_per_take: payload.doseUnitsPerTake,
          doses_per_day: payload.dosesPerDay,
          source_label: payload.sourceLabel,
        },
      );
    } catch {
      // ignore
    }
  } else {
    const nextStatus =
      payload.action === "DISCONTINUE" ? "DISCONTINUED" : "ACTIVE";

    if (payload.recordId) {
      const { error } = await ctx.db
        .from("patient_medication_records")
        .update({
          status: nextStatus,
          discontinued_at: nextStatus === "DISCONTINUED" ? nowIso : null,
          discontinued_by:
            nextStatus === "DISCONTINUED" ? ctx.userEmail : null,
          discontinued_reason:
            nextStatus === "DISCONTINUED"
              ? payload.reason || "Đã ngưng thuốc"
              : null,
          updated_at: nowIso,
        })
        .eq("clinic_id", ctx.clinic.id)
        .eq("patient_id", patientId)
        .eq("id", payload.recordId);

      if (error) {
        return NextResponse.json(
          { error: `Không thể cập nhật trạng thái thuốc: ${error.message}` },
          { status: 500 },
        );
      }
    } else if (payload.prescriptionItemId) {
      const { error } = await ctx.db.from("patient_medication_records").upsert(
        {
          clinic_id: ctx.clinic.id,
          patient_id: patientId,
          source_type: "PRESCRIPTION",
          prescription_id: payload.prescriptionId ?? null,
          prescription_item_id: payload.prescriptionItemId,
          drug_id: payload.drugId ?? null,
          custom_drug_name: payload.drugName,
          dose_units_per_take: payload.doseUnitsPerTake,
          doses_per_day: payload.dosesPerDay,
          source_label: "Đơn thuốc phòng khám",
          status: nextStatus,
          discontinued_at: nextStatus === "DISCONTINUED" ? nowIso : null,
          discontinued_by:
            nextStatus === "DISCONTINUED" ? ctx.userEmail : null,
          discontinued_reason:
            nextStatus === "DISCONTINUED"
              ? payload.reason || "Đã ngưng thuốc"
              : null,
          updated_at: nowIso,
        },
        { onConflict: "clinic_id,prescription_item_id" },
      );

      if (error) {
        return NextResponse.json(
          { error: `Không thể lưu trạng thái Đã ngưng: ${error.message}` },
          { status: 500 },
        );
      }
    }

    try {
      await appendAuditLog(
        ctx.clinic.id,
        ctx.userEmail,
        nextStatus === "DISCONTINUED"
          ? "UNIFIED_MED_DISCONTINUED"
          : "UNIFIED_MED_REACTIVATED",
        "patients",
        patientId,
        {
          drug_name: payload.drugName,
          prescription_item_id: payload.prescriptionItemId ?? null,
          record_id: payload.recordId ?? null,
          reason: payload.reason,
        },
      );
    } catch {
      // ignore
    }
  }

  const refreshed = await loadUnifiedMedicationList(
    ctx.db,
    ctx.clinic.id,
    patientId,
  );
  return NextResponse.json({ ok: true, ...refreshed });
}
