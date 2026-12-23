import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { fetchClinicCatalogDrugs } from "@/lib/db-server";
import { isMissingSchemaError } from "@/lib/schema-compat";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type ActiveIngredient,
  type Drug,
  type DrugIngredient,
  type PatientMedicationRecord,
  type Prescription,
  type PrescriptionItem,
  type UnifiedMedicationEntry,
} from "@/lib/types";

/**
 * Tải Danh sách Thuốc Hợp nhất của bệnh nhân (mô hình FMK — Đan Mạch):
 * Gộp toàn bộ thuốc đang uống từ mọi đơn thuốc đã kê (chưa hủy) VÀ thuốc mua ngoài /
 * thuốc bệnh viện khác, đồng bộ trạng thái "Đang dùng" / "Đã ngưng".
 */
export async function loadUnifiedMedicationList(
  db: SupabaseClient,
  clinicId: string,
  patientId: string,
): Promise<{
  entries: UnifiedMedicationEntry[];
  activeCount: number;
  discontinuedCount: number;
  outsideActiveCount: number;
}> {
  const [rxRes, pmrRes, catalogDrugs, ingRes, diRes] = await Promise.all([
    db
      .from("prescriptions")
      .select(PRESCRIPTION_PUBLIC_COLUMNS)
      .eq("clinic_id", clinicId)
      .eq("patient_id", patientId)
      .neq("status", "CANCELLED")
      .order("created_at", { ascending: false })
      .limit(40),
    db
      .from("patient_medication_records")
      .select(
        "id, clinic_id, patient_id, source_type, prescription_id, prescription_item_id, drug_id, custom_drug_name, dose_units_per_take, doses_per_day, source_label, status, discontinued_at, discontinued_by, discontinued_reason, started_at, updated_at",
      )
      .eq("clinic_id", clinicId)
      .eq("patient_id", patientId)
      .order("started_at", { ascending: false }),
    fetchClinicCatalogDrugs(db, clinicId),
    db
      .from("active_ingredients")
      .select(
        "id, code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note",
      ),
    db.from("drug_ingredients").select("drug_id, ingredient_id, amount_mg"),
  ]);

  const prescriptions = (rxRes.data ?? []) as Prescription[];
  const pmrRows: PatientMedicationRecord[] =
    pmrRes.error && isMissingSchemaError(pmrRes.error)
      ? []
      : ((pmrRes.data ?? []) as PatientMedicationRecord[]);

  const drugById = new Map<string, Drug>(catalogDrugs.map((d) => [d.id, d]));
  const ingById = new Map<string, ActiveIngredient>(
    ((ingRes.data ?? []) as ActiveIngredient[]).map((i) => [i.id, i]),
  );
  const ingredientsByDrugId = new Map<
    string,
    Array<{ code: string; name: string; amount_mg: number }>
  >();

  for (const di of (diRes.data ?? []) as DrugIngredient[]) {
    const ing = ingById.get(di.ingredient_id);
    if (!ing) continue;
    const list = ingredientsByDrugId.get(di.drug_id) ?? [];
    list.push({
      code: ing.code,
      name: ing.name,
      amount_mg: Number(di.amount_mg),
    });
    ingredientsByDrugId.set(di.drug_id, list);
  }

  const rxIds = prescriptions.map((r) => r.id);
  let rxItems: PrescriptionItem[] = [];
  if (rxIds.length > 0) {
    const itemsRes = await db
      .from("prescription_items")
      .select(
        "id, prescription_id, drug_id, quantity, dose_units_per_take, doses_per_day, days_supply, unit_price, allocated_batches",
      )
      .in("prescription_id", rxIds);
    rxItems = (itemsRes.data ?? []) as PrescriptionItem[];
  }

  const rxById = new Map(prescriptions.map((r) => [r.id, r]));
  const pmrByRxItemId = new Map<string, PatientMedicationRecord>();
  const outsideRecords: PatientMedicationRecord[] = [];

  for (const rec of pmrRows) {
    if (rec.prescription_item_id) {
      pmrByRxItemId.set(rec.prescription_item_id, rec);
    } else if (rec.source_type === "OUTSIDE") {
      outsideRecords.push(rec);
    }
  }

  const entries: UnifiedMedicationEntry[] = [];
  const nowMs = Date.now();

  // 1. Thuốc từ mọi đơn đã kê
  for (const item of rxItems) {
    const rx = rxById.get(item.prescription_id);
    if (!rx) continue;
    const drug = drugById.get(item.drug_id);
    const override = pmrByRxItemId.get(item.id);

    const startedIso = rx.dispensed_at ?? rx.created_at;
    const startedMs = Date.parse(startedIso);
    const supplyEndMs =
      !Number.isNaN(startedMs) && item.days_supply > 0
        ? startedMs + (item.days_supply + 1) * 24 * 60 * 60 * 1000
        : nowMs + 86400000;

    // Nếu không có bản ghi override thủ công: tự động coi là đã hoàn tất đợt uống nếu hết số ngày cấp (> days_supply + 1 ngày)
    const autoExpiredCourse = supplyEndMs < nowMs;
    const effectiveStatus = override
      ? override.status
      : autoExpiredCourse
        ? "DISCONTINUED"
        : "ACTIVE";

    entries.push({
      key: `rx-item-${item.id}`,
      record_id: override?.id ?? null,
      source_type: "PRESCRIPTION",
      source_label: `Đơn ${rx.code}${rx.diagnosis_note ? ` · ${rx.diagnosis_note}` : ""}`,
      prescription_id: rx.id,
      prescription_code: rx.code,
      prescription_item_id: item.id,
      drug_id: item.drug_id,
      drug_code: drug?.code ?? null,
      brand_name: drug?.brand_name ?? override?.custom_drug_name ?? "Thuốc trong đơn",
      dosage_form: drug?.dosage_form ?? null,
      unit: drug?.unit ?? "viên",
      dose_units_per_take: Number(item.dose_units_per_take),
      doses_per_day: Number(item.doses_per_day),
      days_supply: Number(item.days_supply),
      status: effectiveStatus,
      started_at: startedIso,
      discontinued_at:
        override?.discontinued_at ??
        (autoExpiredCourse ? new Date(supplyEndMs).toISOString() : null),
      discontinued_by: override?.discontinued_by ?? null,
      discontinued_reason:
        override?.discontinued_reason ??
        (autoExpiredCourse && !override
          ? `Đã hết liệu trình ${item.days_supply} ngày của đơn ${rx.code}`
          : null),
      ingredients: ingredientsByDrugId.get(item.drug_id) ?? [],
    });
  }

  // 2. Thuốc mua ngoài / tự khai báo / đơn tuyến khác
  for (const out of outsideRecords) {
    const drug = out.drug_id ? drugById.get(out.drug_id) : undefined;
    entries.push({
      key: `outside-${out.id}`,
      record_id: out.id,
      source_type: "OUTSIDE",
      source_label: out.source_label || "Thuốc mua ngoài / tự khai báo",
      prescription_id: null,
      prescription_code: null,
      prescription_item_id: null,
      drug_id: out.drug_id,
      drug_code: drug?.code ?? null,
      brand_name: drug?.brand_name ?? out.custom_drug_name,
      dosage_form: drug?.dosage_form ?? null,
      unit: drug?.unit ?? "viên",
      dose_units_per_take: Number(out.dose_units_per_take),
      doses_per_day: Number(out.doses_per_day),
      days_supply: null,
      status: out.status,
      started_at: out.started_at,
      discontinued_at: out.discontinued_at,
      discontinued_by: out.discontinued_by,
      discontinued_reason: out.discontinued_reason,
      ingredients: out.drug_id ? (ingredientsByDrugId.get(out.drug_id) ?? []) : [],
    });
  }

  // Sắp xếp: Đang uống (ACTIVE) lên trước, mới nhất trước
  entries.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === "ACTIVE" ? -1 : 1;
    }
    return Date.parse(b.started_at) - Date.parse(a.started_at);
  });

  const activeCount = entries.filter((e) => e.status === "ACTIVE").length;
  const discontinuedCount = entries.length - activeCount;
  const outsideActiveCount = entries.filter(
    (e) => e.status === "ACTIVE" && e.source_type === "OUTSIDE",
  ).length;

  return {
    entries,
    activeCount,
    discontinuedCount,
    outsideActiveCount,
  };
}
