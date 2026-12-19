import "server-only";

import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  buildHomeVital,
  type HomeVital,
  type VitalKind,
} from "@/lib/home-vitals-shared";
import {
  extractPrescriptionMeta,
  mergePrescriptionMeta,
} from "@/lib/prescription-meta";
import { isMissingSchemaError } from "@/lib/schema-compat";
import type { Json } from "@/lib/types";

const META_VITALS_LIMIT = 60;

export interface HomeVitalContext {
  prescriptionId: string;
  patientId: string;
  clinicId: string;
  shareToken: string;
}

export interface HomeVitalInput {
  kind: VitalKind;
  systolic?: number | null;
  diastolic?: number | null;
  glucose_mmol?: number | null;
  note?: string | null;
  measuredAt?: string;
}

interface VitalRow {
  id: string;
  kind: VitalKind;
  systolic: number | null;
  diastolic: number | null;
  glucose_mmol: number | string | null;
  note: string | null;
  measured_at: string;
}

function rowToVital(row: VitalRow): HomeVital {
  return buildHomeVital({
    id: row.id,
    kind: row.kind,
    systolic: row.systolic,
    diastolic: row.diastolic,
    glucose_mmol: row.glucose_mmol === null ? null : Number(row.glucose_mmol),
    note: row.note,
    measured_at: row.measured_at,
  });
}

/**
 * Lưu chỉ số tại nhà. Ưu tiên bảng `patient_home_vitals`;
 * nếu chưa chạy cập nhật cơ sở dữ liệu thì lưu dự phòng trong hồ sơ đơn thuốc.
 */
export async function persistHomeVital(
  db: SupabaseClient,
  ctx: HomeVitalContext,
  input: HomeVitalInput,
): Promise<{ vital: HomeVital; storage: "table" | "prescription" }> {
  const vital = buildHomeVital({
    id: randomUUID(),
    kind: input.kind,
    systolic: input.systolic,
    diastolic: input.diastolic,
    glucose_mmol: input.glucose_mmol,
    note: input.note,
    measured_at: input.measuredAt ?? new Date().toISOString(),
  });

  const { error } = await db.from("patient_home_vitals").insert({
    id: vital.id,
    prescription_id: ctx.prescriptionId,
    patient_id: ctx.patientId,
    clinic_id: ctx.clinicId,
    share_token: ctx.shareToken,
    kind: vital.kind,
    systolic: vital.systolic,
    diastolic: vital.diastolic,
    glucose_mmol: vital.glucose_mmol,
    level: vital.level,
    note: vital.note,
    measured_at: vital.measured_at,
  });

  if (!error) {
    return { vital, storage: "table" };
  }
  if (!isMissingSchemaError(error)) {
    throw new Error(error.message);
  }

  // Dự phòng: lưu trong hồ sơ đơn thuốc (tương thích khi chưa chạy SQL)
  const { data: rx, error: rxErr } = await db
    .from("prescriptions")
    .select("safety_report")
    .eq("id", ctx.prescriptionId)
    .maybeSingle<{ safety_report: Json | null }>();
  if (rxErr || !rx) {
    throw new Error(rxErr?.message ?? "Không tìm thấy đơn thuốc để lưu chỉ số.");
  }

  const meta = extractPrescriptionMeta(rx.safety_report);
  const nextVitals = [...(meta.home_vitals ?? []), vital].slice(-META_VITALS_LIMIT);
  const nextReport = mergePrescriptionMeta(rx.safety_report, {
    home_vitals: nextVitals,
  });
  const { error: updateErr } = await db
    .from("prescriptions")
    .update({ safety_report: nextReport as unknown as Json })
    .eq("id", ctx.prescriptionId);
  if (updateErr) {
    throw new Error(updateErr.message);
  }
  return { vital, storage: "prescription" };
}

/** Đọc lịch sử chỉ số tại nhà của một bệnh nhân (gộp bảng chính + lưu dự phòng). */
export async function loadPatientHomeVitals(
  db: SupabaseClient,
  patientId: string,
  limit = 30,
): Promise<HomeVital[]> {
  const merged = new Map<string, HomeVital>();

  const { data: rows, error } = await db
    .from("patient_home_vitals")
    .select("id, kind, systolic, diastolic, glucose_mmol, note, measured_at")
    .eq("patient_id", patientId)
    .order("measured_at", { ascending: false })
    .limit(limit);

  if (!error && rows) {
    for (const row of rows as VitalRow[]) {
      merged.set(row.id, rowToVital(row));
    }
  }

  const { data: rxRows } = await db
    .from("prescriptions")
    .select("safety_report")
    .eq("patient_id", patientId)
    .order("created_at", { ascending: false })
    .limit(20);

  for (const rx of (rxRows ?? []) as Array<{ safety_report: Json | null }>) {
    const meta = extractPrescriptionMeta(rx.safety_report);
    for (const v of meta.home_vitals ?? []) {
      if (!merged.has(v.id)) {
        merged.set(
          v.id,
          buildHomeVital({
            id: v.id,
            kind: v.kind,
            systolic: v.systolic,
            diastolic: v.diastolic,
            glucose_mmol: v.glucose_mmol,
            note: v.note,
            measured_at: v.measured_at,
          }),
        );
      }
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => Date.parse(b.measured_at) - Date.parse(a.measured_at))
    .slice(0, limit);
}
