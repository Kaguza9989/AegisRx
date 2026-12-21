import {
  isPediatricOrLowWeight,
  parsePatientProfile,
} from "@/lib/patient-profile";
import type {
  ActiveIngredient,
  Drug,
  DrugIngredient,
  IngredientInteraction,
  MealTiming,
  Patient,
} from "@/lib/types";

export type ClinicalAlertSeverity = "CRITICAL" | "WARNING" | "MILD";
export type ClinicalAlertType =
  | "ALLERGY"
  | "OVERDOSE"
  | "NEAR_MAX_DOSE"
  | "DUPLICATE_INGREDIENT"
  | "INTERACTION"
  | "PREGNANCY_LACTATION"
  | "ORGAN_IMPAIRMENT"
  | "PEDIATRIC_WEIGHT"
  | "CHRONIC_DISEASE";

export type OverallSafetyStatus = "SAFE" | "WARNING" | "CRITICAL";

export interface SafetyAlert {
  id: string;
  type: ClinicalAlertType;
  severity: ClinicalAlertSeverity;
  title: string;
  description: string;
  clinical_advice: string;
  involved_drugs: string[];
  involved_ingredients: string[];
  min_separation_hours?: number;
}

export interface IngredientDoseSummary {
  ingredient_id: string;
  ingredient_code: string;
  ingredient_name: string;
  category: string;
  daily_mg: number;
  max_daily_mg: number;
  weight_based_limit_mg: number | null;
  effective_limit_mg: number;
  percent_of_max: number;
  is_overdose: boolean;
  is_duplicate: boolean;
  source_drugs: Array<{
    drug_id: string;
    brand_name: string;
    amount_mg_per_unit: number;
    daily_mg_contribution: number;
  }>;
}

export interface ScheduleDrugEntry {
  drug_id: string;
  brand_name: string;
  dose_units_per_take: number;
  unit: string;
  meal_timing: MealTiming;
  meal_instruction: string;
  separation_note: string | null;
}

export interface ScheduleSlot {
  slot_id: string;
  time: string;
  label: string;
  hour_numeric: number;
  period: "MORNING" | "NOON" | "AFTERNOON" | "EVENING" | "NIGHT";
  drugs: ScheduleDrugEntry[];
}

export interface SafetyReport {
  overall_status: OverallSafetyStatus;
  requires_override: boolean;
  summary_text: string;
  alerts: SafetyAlert[];
  ingredient_doses: IngredientDoseSummary[];
  stats: {
    critical_count: number;
    warning_count: number;
    mild_count: number;
    drug_count: number;
    active_ingredient_count: number;
  };
}

export interface SafetyEngineItem {
  drug_id: string;
  dose_units_per_take: number;
  doses_per_day: number;
  days_supply: number;
}

export interface SafetyEngineInput {
  patient: Pick<
    Patient,
    "id" | "full_name" | "birth_year" | "weight_kg" | "allergies"
  > & { notes?: string | null };
  items: SafetyEngineItem[];
  drugs: Drug[];
  ingredients: ActiveIngredient[];
  drugIngredients: DrugIngredient[];
  interactions: IngredientInteraction[];
  currentYear?: number;
}

export interface SafetyEngineResult {
  safety_report: SafetyReport;
  schedule_plan: ScheduleSlot[];
}

interface SlotDefinition {
  slot_id: string;
  time: string;
  label: string;
  hour_numeric: number;
  period: ScheduleSlot["period"];
  meal_type: "BEFORE_MEAL" | "AFTER_MEAL" | "ANYTIME";
}

const SLOT_DEFINITIONS: SlotDefinition[] = [
  {
    slot_id: "06:30",
    time: "06:30",
    label: "Sáng sớm (Trước ăn sáng 30 phút)",
    hour_numeric: 6.5,
    period: "MORNING",
    meal_type: "BEFORE_MEAL",
  },
  {
    slot_id: "07:30",
    time: "07:30",
    label: "Buổi sáng (Sau ăn sáng)",
    hour_numeric: 7.5,
    period: "MORNING",
    meal_type: "AFTER_MEAL",
  },
  {
    slot_id: "12:00",
    time: "12:00",
    label: "Buổi trưa (Sau ăn trưa)",
    hour_numeric: 12.0,
    period: "NOON",
    meal_type: "AFTER_MEAL",
  },
  {
    slot_id: "17:30",
    time: "17:30",
    label: "Buổi chiều (Trước ăn tối 30 phút)",
    hour_numeric: 17.5,
    period: "AFTERNOON",
    meal_type: "BEFORE_MEAL",
  },
  {
    slot_id: "19:00",
    time: "19:00",
    label: "Buổi tối (Sau ăn tối)",
    hour_numeric: 19.0,
    period: "EVENING",
    meal_type: "AFTER_MEAL",
  },
  {
    slot_id: "21:30",
    time: "21:30",
    label: "Buổi đêm (Trước khi ngủ)",
    hour_numeric: 21.5,
    period: "NIGHT",
    meal_type: "ANYTIME",
  },
];

function mealInstructionLabel(timing: MealTiming): string {
  switch (timing) {
    case "BEFORE_MEAL":
      return "Uống lúc đói / trước ăn 30 phút";
    case "AFTER_MEAL":
      return "Uống ngay sau bữa ăn";
    case "ANYTIME":
    default:
      return "Uống cố định khung giờ, không phụ thuộc bữa ăn";
  }
}

function defaultSlotsForDrug(timing: MealTiming, dosesPerDay: number): string[] {
  if (timing === "BEFORE_MEAL") {
    if (dosesPerDay === 1) return ["06:30"];
    if (dosesPerDay === 2) return ["06:30", "17:30"];
    if (dosesPerDay === 3) return ["06:30", "12:00", "17:30"];
    return ["06:30", "12:00", "17:30", "21:30"];
  }
  if (timing === "AFTER_MEAL") {
    if (dosesPerDay === 1) return ["07:30"];
    if (dosesPerDay === 2) return ["07:30", "19:00"];
    if (dosesPerDay === 3) return ["07:30", "12:00", "19:00"];
    return ["07:30", "12:00", "19:00", "21:30"];
  }
  // ANYTIME
  if (dosesPerDay === 1) return ["07:30"];
  if (dosesPerDay === 2) return ["07:30", "19:00"];
  if (dosesPerDay === 3) return ["07:30", "12:00", "19:00"];
  return ["06:30", "12:00", "17:30", "21:30"];
}

function roundNumber(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * AegisRx Deterministic Clinical Safety Engine.
 * 100% toán học & dữ liệu hoạt chất gốc — KHÔNG gọi AI.
 */
export function evaluatePrescriptionSafety(
  input: SafetyEngineInput,
): SafetyEngineResult {
  const drugMap = new Map<string, Drug>();
  for (const d of input.drugs) {
    drugMap.set(d.id, d);
  }

  const ingredientMap = new Map<string, ActiveIngredient>();
  for (const ing of input.ingredients) {
    ingredientMap.set(ing.id, ing);
  }

  const drugToIngredients = new Map<string, DrugIngredient[]>();
  for (const di of input.drugIngredients) {
    const list = drugToIngredients.get(di.drug_id) ?? [];
    list.push(di);
    drugToIngredients.set(di.drug_id, list);
  }

  // Gom các item trùng drug_id nếu người dùng chọn trùng biệt dược
  const mergedItemsMap = new Map<string, SafetyEngineItem>();
  for (const item of input.items) {
    if (!drugMap.has(item.drug_id)) continue;
    const existing = mergedItemsMap.get(item.drug_id);
    if (!existing) {
      mergedItemsMap.set(item.drug_id, { ...item });
    } else {
      mergedItemsMap.set(item.drug_id, {
        drug_id: item.drug_id,
        dose_units_per_take: existing.dose_units_per_take + item.dose_units_per_take,
        doses_per_day: Math.max(existing.doses_per_day, item.doses_per_day),
        days_supply: Math.max(existing.days_supply, item.days_supply),
      });
    }
  }
  const activeItems = Array.from(mergedItemsMap.values());

  const alerts: SafetyAlert[] = [];

  // Chuẩn hóa danh sách mã dị ứng của bệnh nhân
  const allergySet = new Set(
    (input.patient.allergies ?? [])
      .map((code) => String(code).trim().toUpperCase())
      .filter(Boolean),
  );

  // 1. Tính tổng liều cộng dồn theo từng hoạt chất gốc
  const ingredientAccum = new Map<
    string,
    {
      ingredient: ActiveIngredient;
      dailyMg: number;
      sources: IngredientDoseSummary["source_drugs"];
    }
  >();

  for (const item of activeItems) {
    const drug = drugMap.get(item.drug_id);
    if (!drug) continue;
    const components = drugToIngredients.get(drug.id) ?? [];

    for (const comp of components) {
      const ing = ingredientMap.get(comp.ingredient_id);
      if (!ing) continue;

      const contribution =
        Number(comp.amount_mg) *
        Number(item.dose_units_per_take) *
        Number(item.doses_per_day);

      const entry = ingredientAccum.get(ing.id) ?? {
        ingredient: ing,
        dailyMg: 0,
        sources: [],
      };
      entry.dailyMg += contribution;
      entry.sources.push({
        drug_id: drug.id,
        brand_name: drug.brand_name,
        amount_mg_per_unit: Number(comp.amount_mg),
        daily_mg_contribution: roundNumber(contribution, 3),
      });
      ingredientAccum.set(ing.id, entry);
    }
  }

  // 2. Kiểm tra Dị ứng (CRITICAL) & Trùng hoạt chất / Quá liều (WARNING / CRITICAL)
  const ingredientDoses: IngredientDoseSummary[] = [];
  const patientWeight =
    input.patient.weight_kg !== null && Number(input.patient.weight_kg) > 0
      ? Number(input.patient.weight_kg)
      : null;

  for (const [ingId, entry] of ingredientAccum.entries()) {
    const { ingredient, sources } = entry;
    const dailyMg = roundNumber(entry.dailyMg, 3);
    const maxDailyMg = Number(ingredient.max_daily_mg ?? 0);
    const weightLimitMg =
      ingredient.max_daily_mg_per_kg !== null &&
      Number(ingredient.max_daily_mg_per_kg) > 0 &&
      patientWeight !== null
        ? roundNumber(Number(ingredient.max_daily_mg_per_kg) * patientWeight, 2)
        : null;

    let effectiveLimitMg = maxDailyMg;
    if (weightLimitMg !== null && (effectiveLimitMg <= 0 || weightLimitMg < effectiveLimitMg)) {
      effectiveLimitMg = weightLimitMg;
    }

    const percentOfMax =
      effectiveLimitMg > 0
        ? roundNumber((dailyMg / effectiveLimitMg) * 100, 1)
        : 0;
    const isOverdose = effectiveLimitMg > 0 && dailyMg > effectiveLimitMg;
    const isDuplicate = sources.length >= 2;
    const brandNames = sources.map((s) => s.brand_name);

    ingredientDoses.push({
      ingredient_id: ingId,
      ingredient_code: ingredient.code,
      ingredient_name: ingredient.name,
      category: ingredient.category ?? "Khác",
      daily_mg: dailyMg,
      max_daily_mg: maxDailyMg,
      weight_based_limit_mg: weightLimitMg,
      effective_limit_mg: effectiveLimitMg,
      percent_of_max: percentOfMax,
      is_overdose: isOverdose,
      is_duplicate: isDuplicate,
      source_drugs: sources,
    });

    // 2a. Kiểm tra dị ứng
    if (allergySet.has(ingredient.code.toUpperCase())) {
      alerts.push({
        id: `ALLERGY_${ingredient.code}`,
        type: "ALLERGY",
        severity: "CRITICAL",
        title: `CHỐNG CHỈ ĐỊNH DỊ ỨNG: ${ingredient.name}`,
        description: `Bệnh nhân ${input.patient.full_name} có tiền sử dị ứng hoạt chất ${ingredient.code} (${ingredient.name}), hiện có trong: ${brandNames.join(", ")}.`,
        clinical_advice:
          "Ngừng ngay thuốc chứa hoạt chất dị ứng và đổi sang nhóm điều trị thay thế an toàn. Chỉ vượt cảnh báo khi có phác đồ giải mẫn cảm và xác nhận trách nhiệm lâm sàng.",
        involved_drugs: brandNames,
        involved_ingredients: [ingredient.name],
      });
    }

    // 2b. Kiểm tra quá liều hoạt chất
    if (isOverdose) {
      const limitNote =
        weightLimitMg !== null && weightLimitMg === effectiveLimitMg
          ? `ngưỡng theo cân nặng ${patientWeight} kg (${effectiveLimitMg.toLocaleString("vi-VN")} mg/ngày)`
          : `ngưỡng tối đa chuẩn (${effectiveLimitMg.toLocaleString("vi-VN")} mg/ngày)`;

      alerts.push({
        id: `OVERDOSE_${ingredient.code}`,
        type: "OVERDOSE",
        severity: "CRITICAL",
        title: `QUÁ LIỀU HOẠT CHẤT: ${ingredient.name} (${percentOfMax}%)`,
        description: `Tổng liều cộng dồn đạt ${dailyMg.toLocaleString("vi-VN")} mg/ngày từ [${brandNames.join(" + ")}], vượt ${limitNote}. ${ingredient.warning_note ?? ""}`.trim(),
        clinical_advice:
          "Giảm số lần dùng/ngày, giảm số viên/lần hoặc loại bỏ biệt dược trùng hoạt chất để đưa tổng liều về dưới 100% ngưỡng an toàn.",
        involved_drugs: brandNames,
        involved_ingredients: [ingredient.name],
      });
    } else if (effectiveLimitMg > 0 && percentOfMax >= 80) {
      alerts.push({
        id: `NEAR_MAX_${ingredient.code}`,
        type: "NEAR_MAX_DOSE",
        severity: "WARNING",
        title: `Cận ngưỡng liều tối đa: ${ingredient.name} (${percentOfMax}%)`,
        description: `Tổng liều ${dailyMg.toLocaleString("vi-VN")} mg/ngày đã đạt ${percentOfMax}% giới hạn an toàn (${effectiveLimitMg.toLocaleString("vi-VN")} mg/ngày). ${ingredient.warning_note ?? ""}`.trim(),
        clinical_advice:
          "Dặn dò bệnh nhân không tự ý mua thêm thuốc hạ sốt/giảm đau ngoài đơn và theo dõi chức năng gan/thận nếu dùng kéo dài.",
        involved_drugs: brandNames,
        involved_ingredients: [ingredient.name],
      });
    }

    // 2c. Kiểm tra trùng hoạt chất giữa nhiều biệt dược
    if (isDuplicate) {
      alerts.push({
        id: `DUP_${ingredient.code}`,
        type: "DUPLICATE_INGREDIENT",
        severity: isOverdose ? "WARNING" : "WARNING",
        title: `Trùng hoạt chất ẩn: ${ingredient.name}`,
        description: `Có ${sources.length} biệt dược trong đơn cùng chứa ${ingredient.name}: ${sources
          .map((s) => `${s.brand_name} (${s.daily_mg_contribution} mg/ngày)`)
          .join(", ")}.`,
        clinical_advice:
          "Rà soát lại chỉ định để tránh kê trùng biệt dược phối hợp, gây cộng dồn độc tính không cần thiết.",
        involved_drugs: brandNames,
        involved_ingredients: [ingredient.name],
      });
    }
  }

  const { profile: specialProfile } = parsePatientProfile(input.patient.notes);
  const pediatricInfo = isPediatricOrLowWeight(
    input.patient.birth_year,
    patientWeight,
    input.currentYear ?? 2026,
  );

  // 2d. Quy tắc đặc biệt: Thai kỳ, Cho con bú, Bệnh gan/thận, Bệnh mãn tính & Trẻ em
  const pregnancyContra = new Set([
    "IBUPROFEN",
    "ASPIRIN",
    "WARFARIN",
    "CIPROFLOXACIN",
    "LEVOFLOXACIN",
    "DOXYCYCLINE",
    "TETRACYCLINE",
    "PERINDOPRIL",
    "LOSARTAN",
    "TELMISARTAN",
    "ATORVASTATIN",
    "ROSUVASTATIN",
    "FENOFIBRATE",
    "MELOXICAM",
    "DICLOFENAC",
    "CELECOXIB",
    "MEBENDAZOLE",
  ]);
  const breastfeedingContra = new Set([
    "CIPROFLOXACIN",
    "LEVOFLOXACIN",
    "ASPIRIN",
    "WARFARIN",
    "DOXYCYCLINE",
    "TETRACYCLINE",
    "ATORVASTATIN",
    "ROSUVASTATIN",
    "MELOXICAM",
  ]);

  let pediatricReminderAdded = false;

  for (const [, entry] of ingredientAccum.entries()) {
    const { ingredient, sources } = entry;
    const code = ingredient.code.trim().toUpperCase();
    const dailyMg = roundNumber(entry.dailyMg, 3);
    const brandNames = sources.map((s) => s.brand_name);

    // Thai kỳ
    if (specialProfile.isPregnant) {
      if (pregnancyContra.has(code)) {
        alerts.push({
          id: `PREG_${code}`,
          type: "PREGNANCY_LACTATION",
          severity: "CRITICAL",
          title: `Chống chỉ định thai kỳ: ${ingredient.name}`,
          description: `Bệnh nhân đang mang thai nhưng trong đơn có ${brandNames.join(", ")} chứa ${ingredient.name}. Nhóm hoạt chất này có thể ảnh hưởng xấu đến sự phát triển của thai nhi.`,
          clinical_advice:
            "Ngừng sử dụng và đổi sang thuốc an toàn hơn cho phụ nữ mang thai. Chỉ kê khi lợi ích vượt trội nguy cơ và có xác nhận của bác sĩ.",
          involved_drugs: brandNames,
          involved_ingredients: [ingredient.name],
        });
      } else if (code === "CAFFEINE" && dailyMg > 150) {
        alerts.push({
          id: `PREG_WARN_${code}`,
          type: "PREGNANCY_LACTATION",
          severity: "WARNING",
          title: `Cần lưu ý khi mang thai: ${ingredient.name}`,
          description: `Lượng ${ingredient.name} cộng dồn đạt ${dailyMg} mg/ngày ở phụ nữ đang mang thai (khuyến cáo hạn chế dưới 150 mg/ngày).`,
          clinical_advice:
            "Cân nhắc đổi sang thuốc giảm đau hạ sốt đơn chất không chứa thành phần kích thích tim mạch.",
          involved_drugs: brandNames,
          involved_ingredients: [ingredient.name],
        });
      }
    }

    // Cho con bú
    if (specialProfile.isBreastfeeding) {
      if (breastfeedingContra.has(code)) {
        alerts.push({
          id: `LACT_${code}`,
          type: "PREGNANCY_LACTATION",
          severity: "CRITICAL",
          title: `Chống chỉ định khi cho con bú: ${ingredient.name}`,
          description: `Bệnh nhân đang cho con bú nhưng đơn có ${brandNames.join(", ")} chứa ${ingredient.name}, có nguy cơ bài tiết qua sữa mẹ gây hại cho bé.`,
          clinical_advice:
            "Nên đổi sang lựa chọn an toàn cho bà mẹ đang cho con bú hoặc tư vấn tạm ngừng cho bú trong thời gian dùng thuốc.",
          involved_drugs: brandNames,
          involved_ingredients: [ingredient.name],
        });
      } else if (
        code === "CHLORPHENIRAMINE" ||
        (code === "IBUPROFEN" && dailyMg > 1200)
      ) {
        alerts.push({
          id: `LACT_WARN_${code}`,
          type: "PREGNANCY_LACTATION",
          severity: "WARNING",
          title: `Cần lưu ý khi cho con bú: ${ingredient.name}`,
          description: `${brandNames.join(", ")} có thể gây buồn ngủ hoặc ảnh hưởng nhẹ cho trẻ bú mẹ nếu dùng liều cao kéo dài.`,
          clinical_advice:
            "Dùng liều thấp nhất trong thời gian ngắn và theo dõi biểu hiện của trẻ.",
          involved_drugs: brandNames,
          involved_ingredients: [ingredient.name],
        });
      }
    }

    // Bệnh lý về gan
    if (specialProfile.hasLiverDisease) {
      if (code === "PARACETAMOL") {
        if (dailyMg > 2000) {
          alerts.push({
            id: `LIVER_CRIT_${code}`,
            type: "ORGAN_IMPAIRMENT",
            severity: "CRITICAL",
            title: `Nguy hiểm cho người bệnh gan: ${ingredient.name}`,
            description: `Tổng liều ${dailyMg} mg/ngày vượt ngưỡng an toàn cho người có bệnh lý về gan (tối đa 2.000 mg/ngày).`,
            clinical_advice:
              "Giảm liều ngay về dưới 2.000 mg/ngày hoặc bỏ bớt thuốc trùng thành phần.",
            involved_drugs: brandNames,
            involved_ingredients: [ingredient.name],
          });
        } else {
          alerts.push({
            id: `LIVER_WARN_${code}`,
            type: "ORGAN_IMPAIRMENT",
            severity: "WARNING",
            title: `Cần thận trọng với bệnh gan: ${ingredient.name}`,
            description: `Bệnh nhân có bệnh lý về gan, đang dùng ${dailyMg} mg/ngày ${ingredient.name}.`,
            clinical_advice:
              "Chỉ dùng thời gian ngắn nhất có thể và nhắc người bệnh tuyệt đối không uống thêm thuốc hạ sốt ngoài đơn.",
            involved_drugs: brandNames,
            involved_ingredients: [ingredient.name],
          });
        }
      } else if (
        code === "IBUPROFEN" ||
        code === "ASPIRIN" ||
        code === "WARFARIN"
      ) {
        alerts.push({
          id: `LIVER_${code}`,
          type: "ORGAN_IMPAIRMENT",
          severity: code === "WARFARIN" ? "CRITICAL" : "WARNING",
          title: `Cần lưu ý với bệnh gan: ${ingredient.name}`,
          description: `Thuốc ${brandNames.join(", ")} làm tăng nguy cơ chảy máu hoặc gánh nặng chuyển hóa ở người có bệnh gan.`,
          clinical_advice:
            "Theo dõi kỹ dấu hiệu bầm tím, đau bụng hoặc vàng da khi sử dụng.",
          involved_drugs: brandNames,
          involved_ingredients: [ingredient.name],
        });
      }
    }

    // Bệnh lý về thận
    if (specialProfile.hasKidneyDisease) {
      if (code === "IBUPROFEN" || code === "ASPIRIN" || code === "METFORMIN") {
        alerts.push({
          id: `KIDNEY_CRIT_${code}`,
          type: "ORGAN_IMPAIRMENT",
          severity: "CRITICAL",
          title: `Nguy hiểm cho người bệnh thận: ${ingredient.name}`,
          description: `Bệnh nhân có bệnh lý về thận nhưng đơn có ${brandNames.join(", ")}. ${
            code === "METFORMIN"
              ? "Thuốc có thể gây biến chứng chuyển hóa nguy hiểm khi chức năng thận suy giảm."
              : "Thuốc giảm đau kháng viêm có thể làm nặng thêm tình trạng suy thận."
          }`,
          clinical_advice:
            "Đổi sang thuốc an toàn cho thận hoặc kiểm tra lại xét nghiệm chức năng thận trước khi kê.",
          involved_drugs: brandNames,
          involved_ingredients: [ingredient.name],
        });
      } else if (
        (code === "CIPROFLOXACIN" || code === "AMOXICILLIN") &&
        dailyMg >= 1500
      ) {
        alerts.push({
          id: `KIDNEY_WARN_${code}`,
          type: "ORGAN_IMPAIRMENT",
          severity: "WARNING",
          title: `Cần chỉnh liều cho bệnh thận: ${ingredient.name}`,
          description: `Liều ${ingredient.name} hiện ở mức ${dailyMg} mg/ngày đối với người có bệnh thận.`,
          clinical_advice:
            "Cần cân nhắc giãn khoảng cách giữa các cữ uống hoặc giảm liều theo mức độ lọc thận.",
          involved_drugs: brandNames,
          involved_ingredients: [ingredient.name],
        });
      }
    }

    // Bệnh mãn tính
    if (
      specialProfile.chronicConditions.includes("Dạ dày") &&
      (code === "IBUPROFEN" || code === "ASPIRIN")
    ) {
      alerts.push({
        id: `CHRONIC_STOMACH_${code}`,
        type: "CHRONIC_DISEASE",
        severity: "CRITICAL",
        title: `Nguy cơ hại dạ dày: ${ingredient.name}`,
        description: `Bệnh nhân có bệnh lý dạ dày nhưng đang dùng ${brandNames.join(", ")}, dễ gây đau rát hoặc chảy máu dạ dày.`,
        clinical_advice:
          "Tránh dùng nhóm giảm đau kháng viêm này; nếu bắt buộc phải uống sau ăn no và có thuốc bảo vệ dạ dày.",
        involved_drugs: brandNames,
        involved_ingredients: [ingredient.name],
      });
    }

    if (
      (specialProfile.chronicConditions.includes("Cao huyết áp") ||
        specialProfile.chronicConditions.includes("Tim mạch")) &&
      (code === "IBUPROFEN" || code === "CAFFEINE")
    ) {
      alerts.push({
        id: `CHRONIC_CV_${code}`,
        type: "CHRONIC_DISEASE",
        severity: "WARNING",
        title: `Lưu ý với bệnh huyết áp/tim mạch: ${ingredient.name}`,
        description: `${brandNames.join(", ")} có thể làm tăng nhẹ huyết áp hoặc nhịp tim ở người có bệnh nền tim mạch, huyết áp.`,
        clinical_advice:
          "Theo dõi huyết áp thường xuyên khi dùng thuốc và tránh dùng kéo dài nhiều ngày.",
        involved_drugs: brandNames,
        involved_ingredients: [ingredient.name],
      });
    }

    // Trẻ em (<15 tuổi hoặc <40 kg)
    if (pediatricInfo.isPediatric) {
      if (code === "ASPIRIN" || code === "CIPROFLOXACIN") {
        alerts.push({
          id: `PED_CRIT_${code}`,
          type: "PEDIATRIC_WEIGHT",
          severity: "CRITICAL",
          title: `Không dùng cho trẻ em: ${ingredient.name}`,
          description: `Bệnh nhân thuộc nhóm trẻ em/nhẹ cân (${
            pediatricInfo.age !== null ? `${pediatricInfo.age} tuổi` : ""
          }${patientWeight ? `, ${patientWeight} kg` : ""}). ${
            code === "ASPIRIN"
              ? "Aspirin có nguy cơ gây biến chứng não - gan nguy hiểm ở trẻ em."
              : "Ciprofloxacin không khuyến cáo dùng thường quy do ảnh hưởng sụn khớp đang phát triển."
          }`,
          clinical_advice:
            "Thay thế ngay bằng thuốc phù hợp lứa tuổi và dạng bào chế dành cho trẻ em.",
          involved_drugs: brandNames,
          involved_ingredients: [ingredient.name],
        });
      }

      if (code === "PARACETAMOL" && patientWeight && patientWeight < 40) {
        for (const src of sources) {
          const item = mergedItemsMap.get(src.drug_id);
          if (!item) continue;
          const singleTakeMg =
            src.amount_mg_per_unit * Number(item.dose_units_per_take);
          const maxSingleTake = roundNumber(patientWeight * 15, 1);
          if (singleTakeMg > patientWeight * 20) {
            alerts.push({
              id: `PED_DOSE_${src.drug_id}`,
              type: "PEDIATRIC_WEIGHT",
              severity: "CRITICAL",
              title: `Liều mỗi lần quá cao so với cân nặng trẻ (${patientWeight} kg)`,
              description: `${src.brand_name} có ${singleTakeMg} mg trong 1 lần uống, vượt xa mức chuẩn 10–15 mg/kg/lần (tối đa khoảng ${maxSingleTake} mg/lần cho bé ${patientWeight} kg).`,
              clinical_advice:
                "Giảm liều hoặc chuyển sang gói/siro hàm lượng thấp hơn cho trẻ em.",
              involved_drugs: [src.brand_name],
              involved_ingredients: [ingredient.name],
            });
          }
        }
      }

      if (!pediatricReminderAdded) {
        pediatricReminderAdded = true;
        alerts.push({
          id: "PED_WEIGHT_REMINDER",
          type: "PEDIATRIC_WEIGHT",
          severity: "WARNING",
          title: `Cần tính liều theo cân nặng trẻ em${patientWeight ? ` (${patientWeight} kg)` : ""}`,
          description: `Bệnh nhân dưới 15 tuổi hoặc dưới 40 kg — cần đối chiếu hàm lượng từng cữ uống theo cân nặng thực tế trước khi xuất đơn.`,
          clinical_advice:
            "Ưu tiên dạng lỏng, gói pha hoặc chia liều chính xác theo cân nặng thay vì viên người lớn.",
          involved_drugs: [],
          involved_ingredients: [],
        });
      }
    }
  }

  // Sắp xếp bảng tổng liều theo % cao nhất lên đầu
  ingredientDoses.sort((a, b) => b.percent_of_max - a.percent_of_max);

  // 3. Kiểm tra Tương tác thuốc 2 chiều (Bidirectional DDI)
  const presentIngredientIds = Array.from(ingredientAccum.keys());
  const presentSet = new Set(presentIngredientIds);
  const separationConstraints: Array<{
    drugAId: string;
    drugBId: string;
    drugAName: string;
    drugBName: string;
    hours: number;
    reason: string;
  }> = [];

  const seenInteractionIds = new Set<string>();
  for (const rule of input.interactions) {
    if (
      !presentSet.has(rule.ingredient_a_id) ||
      !presentSet.has(rule.ingredient_b_id)
    ) {
      continue;
    }
    const pairKey = [rule.ingredient_a_id, rule.ingredient_b_id].sort().join(":");
    if (seenInteractionIds.has(pairKey)) continue;
    seenInteractionIds.add(pairKey);

    const entryA = ingredientAccum.get(rule.ingredient_a_id)!;
    const entryB = ingredientAccum.get(rule.ingredient_b_id)!;

    const drugsA = entryA.sources.map((s) => s.brand_name);
    const drugsB = entryB.sources.map((s) => s.brand_name);
    const involvedDrugs = Array.from(new Set([...drugsA, ...drugsB]));

    const mappedSeverity: ClinicalAlertSeverity =
      rule.severity === "SEVERE"
        ? "CRITICAL"
        : rule.severity === "MODERATE"
          ? "WARNING"
          : "MILD";

    const sepHours = Number(rule.min_separation_hours ?? 0);

    alerts.push({
      id: `DDI_${rule.id}`,
      type: "INTERACTION",
      severity: mappedSeverity,
      title: `Tương tác ${
        rule.severity === "SEVERE"
          ? "NGHIÊM TRỌNG"
          : rule.severity === "MODERATE"
            ? "TRUNG BÌNH"
            : "NHẸ"
      }: ${entryA.ingredient.name} ↔ ${entryB.ingredient.name}`,
      description: `${rule.mechanism ?? "Tương tác dược động học / dược lực học giữa 2 hoạt chất."} (Giữa ${drugsA.join(", ")} và ${drugsB.join(", ")}).`,
      clinical_advice:
        rule.clinical_advice ??
        "Theo dõi lâm sàng sát hoặc cân nhắc đổi phác đồ thay thế.",
      involved_drugs: involvedDrugs,
      involved_ingredients: [entryA.ingredient.name, entryB.ingredient.name],
      min_separation_hours: sepHours > 0 ? sepHours : undefined,
    });

    if (sepHours > 0) {
      for (const sA of entryA.sources) {
        for (const sB of entryB.sources) {
          if (sA.drug_id === sB.drug_id) continue;
          separationConstraints.push({
            drugAId: sA.drug_id,
            drugBId: sB.drug_id,
            drugAName: sA.brand_name,
            drugBName: sB.brand_name,
            hours: sepHours,
            reason: `Tách tối thiểu ${sepHours} giờ do tương tác ${entryA.ingredient.name} ↔ ${entryB.ingredient.name}`,
          });
        }
      }
    }
  }

  // Sắp xếp alerts: CRITICAL -> WARNING -> MILD
  const severityWeight: Record<ClinicalAlertSeverity, number> = {
    CRITICAL: 0,
    WARNING: 1,
    MILD: 2,
  };
  alerts.sort((a, b) => severityWeight[a.severity] - severityWeight[b.severity]);

  // 4. Thuật toán Tự động xếp lịch uống tách giờ (Deterministic Scheduler)
  const slotById = new Map(SLOT_DEFINITIONS.map((s) => [s.slot_id, s]));
  const assignedSlots = new Map<string, string[]>();
  const separationNotes = new Map<string, Set<string>>();

  // Ưu tiên xếp các thuốc BEFORE_MEAL trước (cố định lúc đói) rồi đến AFTER_MEAL và ANYTIME
  const mealPriority: Record<MealTiming, number> = {
    BEFORE_MEAL: 0,
    AFTER_MEAL: 1,
    ANYTIME: 2,
  };
  const sortedForSchedule = [...activeItems].sort((a, b) => {
    const drugA = drugMap.get(a.drug_id)!;
    const drugB = drugMap.get(b.drug_id)!;
    const pDiff = mealPriority[drugA.meal_timing] - mealPriority[drugB.meal_timing];
    if (pDiff !== 0) return pDiff;
    return b.doses_per_day - a.doses_per_day;
  });

  for (const item of sortedForSchedule) {
    const drug = drugMap.get(item.drug_id)!;
    assignedSlots.set(
      item.drug_id,
      defaultSlotsForDrug(drug.meal_timing, item.doses_per_day),
    );
    separationNotes.set(item.drug_id, new Set());
  }

  // Giải ràng buộc tách giờ (min_separation_hours)
  for (const constraint of separationConstraints) {
    const drugA = drugMap.get(constraint.drugAId);
    const drugB = drugMap.get(constraint.drugBId);
    if (!drugA || !drugB) continue;

    // Thuốc ít liều hơn hoặc không phải BEFORE_MEAL sẽ được ưu tiên dịch chuyển
    let fixedId = constraint.drugAId;
    let movableId = constraint.drugBId;
    const itemA = mergedItemsMap.get(constraint.drugAId)!;
    const itemB = mergedItemsMap.get(constraint.drugBId)!;

    if (
      mealPriority[drugB.meal_timing] < mealPriority[drugA.meal_timing] ||
      (mealPriority[drugB.meal_timing] === mealPriority[drugA.meal_timing] &&
        itemB.doses_per_day > itemA.doses_per_day)
    ) {
      fixedId = constraint.drugBId;
      movableId = constraint.drugAId;
    }

    const fixedSlotIds = assignedSlots.get(fixedId) ?? [];
    const fixedHours = fixedSlotIds
      .map((id) => slotById.get(id)?.hour_numeric ?? 0);
    const movableItem = mergedItemsMap.get(movableId)!;
    const movableDrug = drugMap.get(movableId)!;
    const currentMovableIds = assignedSlots.get(movableId) ?? [];

    const hasConflict = currentMovableIds.some((slotId) => {
      const h = slotById.get(slotId)?.hour_numeric ?? 0;
      return fixedHours.some((fh) => Math.abs(h - fh) < constraint.hours);
    });

    if (hasConflict) {
      // Tìm các khung giờ hợp lệ cách tất cả giờ của fixedDrug >= constraint.hours
      const validSlots = SLOT_DEFINITIONS.filter((slot) =>
        fixedHours.every((fh) => Math.abs(slot.hour_numeric - fh) >= constraint.hours),
      );

      // Ưu tiên khung giờ khớp meal_timing trước
      const orderedValid = [...validSlots].sort((s1, s2) => {
        const m1 =
          movableDrug.meal_timing === "ANYTIME" || s1.meal_type === movableDrug.meal_timing
            ? 0
            : 1;
        const m2 =
          movableDrug.meal_timing === "ANYTIME" || s2.meal_type === movableDrug.meal_timing
            ? 0
            : 1;
        if (m1 !== m2) return m1 - m2;
        return s1.hour_numeric - s2.hour_numeric;
      });

      if (orderedValid.length >= movableItem.doses_per_day) {
        const picked = orderedValid
          .slice(0, movableItem.doses_per_day)
          .sort((a, b) => a.hour_numeric - b.hour_numeric)
          .map((s) => s.slot_id);
        assignedSlots.set(movableId, picked);
      } else if (orderedValid.length > 0) {
        assignedSlots.set(
          movableId,
          orderedValid.map((s) => s.slot_id),
        );
      }
    }

    const fixedName = drugMap.get(fixedId)?.brand_name ?? "";
    const movableName = drugMap.get(movableId)?.brand_name ?? "";
    separationNotes
      .get(movableId)
      ?.add(`Đã tự động tách cách ${fixedName} tối thiểu ${constraint.hours} giờ`);
    separationNotes
      .get(fixedId)
      ?.add(`Cần uống cách ${movableName} tối thiểu ${constraint.hours} giờ`);
  }

  // Gom lịch theo khung giờ
  const schedulePlan: ScheduleSlot[] = SLOT_DEFINITIONS.map((def) => {
    const slotDrugs: ScheduleDrugEntry[] = [];
    for (const item of activeItems) {
      const slots = assignedSlots.get(item.drug_id) ?? [];
      if (!slots.includes(def.slot_id)) continue;
      const drug = drugMap.get(item.drug_id)!;
      const notes = Array.from(separationNotes.get(item.drug_id) ?? []);
      slotDrugs.push({
        drug_id: drug.id,
        brand_name: drug.brand_name,
        dose_units_per_take: item.dose_units_per_take,
        unit: drug.unit,
        meal_timing: drug.meal_timing,
        meal_instruction: mealInstructionLabel(drug.meal_timing),
        separation_note: notes.length > 0 ? notes.join("; ") : null,
      });
    }
    return {
      slot_id: def.slot_id,
      time: def.time,
      label: def.label,
      hour_numeric: def.hour_numeric,
      period: def.period,
      drugs: slotDrugs,
    };
  }).filter((slot) => slot.drugs.length > 0);

  const criticalCount = alerts.filter((a) => a.severity === "CRITICAL").length;
  const warningCount = alerts.filter((a) => a.severity === "WARNING").length;
  const mildCount = alerts.filter((a) => a.severity === "MILD").length;

  const overallStatus: OverallSafetyStatus =
    criticalCount > 0
      ? "CRITICAL"
      : warningCount > 0 || mildCount > 0
        ? "WARNING"
        : "SAFE";

  let summaryText =
    "Đơn thuốc an toàn. Không phát hiện dị ứng, trùng hoạt chất, thuốc kỵ nhau hay chống chỉ định đặc biệt.";
  if (overallStatus === "CRITICAL") {
    summaryText = `Phát hiện ${criticalCount} cảnh báo nguy hiểm. Hệ thống chặn xuất đơn cho tới khi đổi thuốc hoặc bác sĩ nhập lý do chuyên môn và tích xác nhận chịu trách nhiệm.`;
  } else if (overallStatus === "WARNING") {
    summaryText = `Phát hiện ${warningCount + mildCount} điểm cần lưu ý. Vui lòng nhập lý do chuyên môn và xác nhận chịu trách nhiệm nếu giữ nguyên đơn thuốc.`;
  }

  return {
    safety_report: {
      overall_status: overallStatus,
      requires_override:
        overallStatus === "CRITICAL" || overallStatus === "WARNING",
      summary_text: summaryText,
      alerts,
      ingredient_doses: ingredientDoses,
      stats: {
        critical_count: criticalCount,
        warning_count: warningCount,
        mild_count: mildCount,
        drug_count: activeItems.length,
        active_ingredient_count: ingredientDoses.length,
      },
    },
    schedule_plan: schedulePlan,
  };
}