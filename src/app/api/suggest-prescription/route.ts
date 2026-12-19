import { NextResponse } from "next/server";
import { z } from "zod";

import { loadClinicalReferenceBundle } from "@/lib/clinical/clinical-data";
import {
  suggestPrescriptionDraft,
  type ValidInventoryDrugContext,
} from "@/lib/clinical/suggest-prescription-ai";
import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import { parsePatientProfile } from "@/lib/patient-profile";
import type { Patient } from "@/lib/types";

const requestSchema = z.object({
  patient_id: z.uuid({ error: "Vui lòng chọn bệnh nhân hợp lệ" }),
  diagnosis_note: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập chẩn đoán bệnh (tối thiểu 3 ký tự)")
    .max(500, "Chẩn đoán tối đa 500 ký tự"),
  symptom_note: z.string().trim().max(500).optional().default(""),
  // Cho phép client truyền kèm thông tin tóm tắt & tồn kho; server vẫn đối chiếu lại với Supabase
  patient_info: z
    .object({
      age: z.number().int().min(0).max(130).nullable().optional(),
      birth_year: z.number().int().min(1900).max(2030).nullable().optional(),
      weight_kg: z.number().positive().max(300).nullable().optional(),
      allergies: z.array(z.string()).optional(),
      is_pregnant: z.boolean().optional(),
      is_breastfeeding: z.boolean().optional(),
      has_liver_disease: z.boolean().optional(),
      has_kidney_disease: z.boolean().optional(),
      chronic_conditions: z.array(z.string()).optional(),
    })
    .optional(),
  available_drugs: z
    .array(
      z.object({
        id: z.string(),
        available_stock: z.number().int().min(0).optional(),
      }),
    )
    .optional(),
});

export async function POST(request: Request) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({
      ok: false,
      fallback: true,
      message:
        "Chưa kết nối được trợ lý gợi ý lúc này, bác sĩ vui lòng chọn thuốc thủ công bên dưới.",
      tomTatChoBacSi: "",
      items: [],
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không đúng định dạng." },
      { status: 400 },
    );
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Vui lòng chọn bệnh nhân và nhập chẩn đoán bệnh trước khi nhận gợi ý.",
      },
      { status: 400 },
    );
  }

  const { patient_id, diagnosis_note, symptom_note, available_drugs } =
    parsed.data;

  // 1. Lấy hồ sơ bệnh nhân thực từ Supabase (đảm bảo thuộc cơ sở hiện tại)
  const [patientRes, bundle] = await Promise.all([
    ctx.db
      .from("patients")
      .select(
        "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
      )
      .eq("id", patient_id)
      .eq("clinic_id", ctx.clinic.id)
      .maybeSingle<Patient>(),
    loadClinicalReferenceBundle(ctx.db, ctx.clinic.id),
  ]);

  if (patientRes.error) {
    return NextResponse.json({
      ok: false,
      fallback: true,
      message:
        "Chưa kết nối được trợ lý gợi ý lúc này, bác sĩ vui lòng chọn thuốc thủ công bên dưới.",
      tomTatChoBacSi: "",
      items: [],
    });
  }

  const patient = patientRes.data;
  if (!patient) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ bệnh nhân thuộc phòng khám hiện tại." },
      { status: 404 },
    );
  }

  const { currentYear } = getVietnamTodayInfo();
  const { cleanNotes, profile } = parsePatientProfile(patient.notes);
  const age =
    patient.birth_year && patient.birth_year > 1900 && patient.birth_year <= currentYear
      ? currentYear - patient.birth_year
      : null;

  // 2. Xây dựng danh mục thuốc ĐANG CÒN HẠN và còn tồn kho > 0 (đối chiếu 100% từ DB)
  const ingMap = new Map(bundle.ingredients.map((i) => [i.id, i]));
  const ingByDrug = new Map<
    string,
    Array<{ code: string; name: string; amount_mg: number }>
  >();

  for (const di of bundle.drugIngredients) {
    const ing = ingMap.get(di.ingredient_id);
    if (!ing) continue;
    const arr = ingByDrug.get(di.drug_id) ?? [];
    arr.push({
      code: ing.code,
      name: ing.name,
      amount_mg: Number(di.amount_mg),
    });
    ingByDrug.set(di.drug_id, arr);
  }

  const clientAllowedMap = available_drugs
    ? new Map(available_drugs.map((d) => [d.id, d.available_stock]))
    : null;

  const validInventoryDrugs: ValidInventoryDrugContext[] = [];
  for (const drug of bundle.drugs) {
    const dbStock = bundle.availableStockByDrug[drug.id] ?? 0;
    if (dbStock <= 0) continue;

    let effectiveStock = dbStock;
    if (clientAllowedMap && clientAllowedMap.has(drug.id)) {
      const clientCap = clientAllowedMap.get(drug.id);
      if (typeof clientCap === "number") {
        effectiveStock = Math.min(dbStock, clientCap);
      }
    }
    if (effectiveStock <= 0) continue;

    validInventoryDrugs.push({
      drugId: drug.id,
      brandName: drug.brand_name,
      unit: drug.unit,
      mealTiming: drug.meal_timing,
      defaultDosesPerDay: drug.default_doses_per_day,
      availableStock: effectiveStock,
      ingredients: ingByDrug.get(drug.id) ?? [],
    });
  }

  // 3. Gọi Gemini API sinh đơn nháp + hậu kiểm nghiêm ngặt phía server
  const draftResult = await suggestPrescriptionDraft({
    patient: {
      age,
      birthYear: patient.birth_year,
      weightKg: patient.weight_kg,
      allergies: Array.isArray(patient.allergies) ? patient.allergies : [],
      isPregnant: profile.isPregnant,
      isBreastfeeding: profile.isBreastfeeding,
      hasLiverDisease: profile.hasLiverDisease,
      hasKidneyDisease: profile.hasKidneyDisease,
      chronicConditions: profile.chronicConditions,
      cleanNotes,
    },
    diagnosisNote: diagnosis_note,
    symptomNote: symptom_note,
    availableDrugs: validInventoryDrugs,
  });

  return NextResponse.json(draftResult);
}
