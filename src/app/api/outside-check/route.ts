import { NextResponse } from "next/server";
import { z } from "zod";

import { loadClinicalReferenceBundle } from "@/lib/clinical/clinical-data";
import { matchMedicineTextToCatalog } from "@/lib/clinical/medicine-matcher";
import {
  evaluatePrescriptionSafety,
  type SafetyEngineItem,
} from "@/lib/clinical/safety-engine";
import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import { verifyPillboxAccess } from "@/lib/security/pillbox-access";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Patient, PrescriptionItem } from "@/lib/types";

const outsideItemSchema = z.object({
  drug_id: z.string().nullable().optional(),
  detected_name: z.string().trim().min(1).max(160),
  dose_units_per_take: z.coerce.number().gt(0).max(10).default(1),
  doses_per_day: z.coerce.number().int().min(1).max(4).default(2),
});

const outsideCheckSchema = z.object({
  patient_id: z.uuid().optional(),
  prescription_id: z.uuid().optional(),
  share_token: z.string().trim().min(8).optional(),
  outside_items: z.array(outsideItemSchema).min(1).max(12),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 },
    );
  }

  const parsed = outsideCheckSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Vui lòng chọn ít nhất 1 thuốc mua ngoài để đối chiếu." },
      { status: 400 },
    );
  }

  const { patient_id, prescription_id, share_token, outside_items } =
    parsed.data;
  const { currentYear } = getVietnamTodayInfo();

  let db;
  let clinicId: string | null = null;
  let targetPatient: Patient | null = null;
  let targetPrescriptionId: string | null = prescription_id ?? null;

  if (share_token) {
    const access = await verifyPillboxAccess(share_token);
    if (!access.prescription) {
      return NextResponse.json(
        { error: "Không tìm thấy sổ thuốc tương ứng." },
        { status: 404 },
      );
    }
    if (!access.authorized) {
      return NextResponse.json(
        { error: "Vui lòng xác nhận mở khóa Sổ thuốc trước khi kiểm tra thuốc." },
        { status: 401 },
      );
    }

    const admin = createAdminClient();
    const { data: pat } = await admin
      .from("patients")
      .select(
        "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
      )
      .eq("id", access.prescription.patient_id)
      .maybeSingle<Patient>();

    db = admin;
    clinicId = access.prescription.clinic_id;
    targetPatient = pat;
    targetPrescriptionId = access.prescription.id;
  } else {
    const ctx = await getClinicSessionContext();
    if (!ctx) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập lại." },
        { status: 401 },
      );
    }
    if (!patient_id) {
      return NextResponse.json(
        { error: "Vui lòng chọn bệnh nhân để đối chiếu." },
        { status: 400 },
      );
    }

    const { data: pat } = await ctx.db
      .from("patients")
      .select(
        "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
      )
      .eq("id", patient_id)
      .eq("clinic_id", ctx.clinic.id)
      .maybeSingle<Patient>();

    db = ctx.db;
    clinicId = ctx.clinic.id;
    targetPatient = pat;
  }

  if (!targetPatient || !clinicId) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ bệnh nhân." },
      { status: 404 },
    );
  }

  const bundle = await loadClinicalReferenceBundle(db, clinicId);

  // Lấy các thuốc trong đơn đang uống (nếu có)
  const existingItems: SafetyEngineItem[] = [];
  if (targetPrescriptionId) {
    const { data: rxItems } = await db
      .from("prescription_items")
      .select("drug_id, dose_units_per_take, doses_per_day, days_supply")
      .eq("prescription_id", targetPrescriptionId);

    for (const ri of (rxItems ?? []) as Pick<
      PrescriptionItem,
      "drug_id" | "dose_units_per_take" | "doses_per_day" | "days_supply"
    >[]) {
      existingItems.push({
        drug_id: ri.drug_id,
        dose_units_per_take: Number(ri.dose_units_per_take),
        doses_per_day: Number(ri.doses_per_day),
        days_supply: Number(ri.days_supply),
      });
    }
  }

  // Đối chiếu tên thuốc mua ngoài về danh mục hệ thống bằng quy tắc cố định
  const validDrugIds = new Set(bundle.drugs.map((d) => d.id));
  const matchedOutsideItems: SafetyEngineItem[] = [];
  const unmatchedNames: string[] = [];

  for (const outItem of outside_items) {
    let resolvedDrugId =
      outItem.drug_id && validDrugIds.has(outItem.drug_id)
        ? outItem.drug_id
        : null;
    if (!resolvedDrugId) {
      const m = matchMedicineTextToCatalog(
        outItem.detected_name,
        "",
        bundle.drugs,
        bundle.ingredients,
      );
      resolvedDrugId = m.matched_drug_id;
    }

    if (resolvedDrugId) {
      matchedOutsideItems.push({
        drug_id: resolvedDrugId,
        dose_units_per_take: outItem.dose_units_per_take,
        doses_per_day: outItem.doses_per_day,
        days_supply: 3,
      });
    } else {
      unmatchedNames.push(outItem.detected_name);
    }
  }

  const evaluation = evaluatePrescriptionSafety({
    patient: targetPatient,
    items: [...existingItems, ...matchedOutsideItems],
    drugs: bundle.drugs,
    ingredients: bundle.ingredients,
    drugIngredients: bundle.drugIngredients,
    interactions: bundle.interactions,
    currentYear,
  });

  const isComplete =
    unmatchedNames.length === 0 && matchedOutsideItems.length > 0;
  const checkStatus: "CRITICAL" | "WARNING" | "INCOMPLETE" | "SAFE" =
    evaluation.safety_report.overall_status === "CRITICAL"
      ? "CRITICAL"
      : evaluation.safety_report.overall_status === "WARNING"
        ? "WARNING"
        : !isComplete
          ? "INCOMPLETE"
          : "SAFE";

  const responseSafetyReport =
    checkStatus === "INCOMPLETE"
      ? {
          ...evaluation.safety_report,
          summary_text:
            matchedOutsideItems.length === 0
              ? "Chưa kiểm tra được thuốc mua ngoài nào vì tên thuốc chưa khớp danh mục đối chiếu. Vui lòng chọn đúng thuốc trong danh mục hoặc hỏi ý kiến bác sĩ, dược sĩ."
              : `Đã đối chiếu ${matchedOutsideItems.length} thuốc trong danh mục nhưng còn ${unmatchedNames.length} thuốc ngoài danh mục (${unmatchedNames.join(", ")}). Chưa kiểm tra được đầy đủ — vui lòng hỏi thêm bác sĩ hoặc dược sĩ.`,
        }
      : checkStatus === "SAFE"
        ? {
            ...evaluation.safety_report,
            summary_text:
              "Chưa thấy cảnh báo dị ứng, trùng hoạt chất, quá liều hay tương tác trong phạm vi danh mục đối chiếu. Người bệnh vẫn nên hỏi ý kiến bác sĩ hoặc dược sĩ trước khi dùng thêm thuốc.",
          }
        : evaluation.safety_report;

  return NextResponse.json({
    safety_report: responseSafetyReport,
    schedule_plan: evaluation.schedule_plan,
    check_status: checkStatus,
    is_complete: isComplete,
    checked_existing_count: existingItems.length,
    checked_outside_count: matchedOutsideItems.length,
    unmatched_names: unmatchedNames,
  });
}
