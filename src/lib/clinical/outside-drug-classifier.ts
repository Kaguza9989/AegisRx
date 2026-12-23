import {
  evaluatePrescriptionSafety,
  type SafetyAlert,
  type SafetyEngineItem,
} from "./safety-engine";
import type {
  ActiveIngredient,
  Drug,
  DrugIngredient,
  IngredientInteraction,
  Patient,
} from "@/lib/types";

export type OutsideSafetyBadgeCode =
  | "DANGER"
  | "CAUTION"
  | "NO_WARNING"
  | "UNVERIFIABLE";

export type OutsideFilterTab = "ALL" | OutsideSafetyBadgeCode;

export const OUTSIDE_BADGE_LABELS: Record<OutsideSafetyBadgeCode, string> = {
  DANGER: "Nguy hiểm",
  CAUTION: "Thận trọng",
  NO_WARNING: "Chưa thấy cảnh báo",
  UNVERIFIABLE: "Chưa kiểm tra được",
};

export const OUTSIDE_FILTER_LABELS: Record<OutsideFilterTab, string> = {
  ALL: "Tất cả",
  DANGER: OUTSIDE_BADGE_LABELS.DANGER,
  CAUTION: OUTSIDE_BADGE_LABELS.CAUTION,
  NO_WARNING: OUTSIDE_BADGE_LABELS.NO_WARNING,
  UNVERIFIABLE: OUTSIDE_BADGE_LABELS.UNVERIFIABLE,
};

export type OutsideClassifierPatient =
  | (Pick<Patient, "id" | "full_name" | "birth_year" | "weight_kg" | "allergies"> & {
      notes?: string | null;
    })
  | null;

export interface OutsideDrugClassification {
  code: OutsideSafetyBadgeCode;
  label: string;
  shortReason: string | null;
  reasons: string[];
  alerts: SafetyAlert[];
  ingredientSummary: string;
}

export interface EvaluatedOutsideCatalogDrug {
  drug: Drug;
  ingredients: Array<{
    id: string;
    code: string;
    name: string;
    amount_mg: number;
  }>;
  ingredientSummary: string;
  searchIndex: string;
  classification: OutsideDrugClassification;
}

export interface OutsideCatalogSearchResult {
  items: EvaluatedOutsideCatalogDrug[];
  filtered: EvaluatedOutsideCatalogDrug[];
  counts: Record<OutsideFilterTab, number>;
}

const NO_PATIENT_PLACEHOLDER: Pick<
  Patient,
  "id" | "full_name" | "birth_year" | "weight_kg" | "allergies"
> & { notes: string | null } = {
  id: "__no_patient__",
  full_name: "Chưa chọn bệnh nhân",
  birth_year: null,
  weight_kg: null,
  allergies: [],
  notes: null,
};

/**
 * Chuẩn hóa chuỗi tiếng Việt để tìm kiếm không phân biệt hoa/thường và dấu.
 * Xử lý riêng chữ đ/Đ vì chuẩn Unicode NFD không tách được đ/Đ.
 */
export function normalizeViSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function formatAmountCompact(amountMg: number): string {
  if (!Number.isFinite(amountMg) || amountMg <= 0) return "";
  if (amountMg < 1) {
    const mcg = Math.round(amountMg * 1000 * 100) / 100;
    return `${mcg}mcg`;
  }
  const rounded = Math.round(amountMg * 100) / 100;
  return `${rounded}mg`;
}

function buildIngredientSummary(
  components: Array<{ name: string; amount_mg: number }>,
): string {
  return components
    .map((c) => {
      const amount = formatAmountCompact(c.amount_mg);
      return amount ? `${c.name} ${amount}` : c.name;
    })
    .join(" + ");
}

/**
 * Rút gọn lý do từ cảnh báo của safety-engine.ts thành cụm ngắn hiển thị cạnh nhãn.
 */
export function formatShortAlertReason(alert: SafetyAlert): string {
  const ingText = alert.involved_ingredients.filter(Boolean).join(", ");
  switch (alert.type) {
    case "ALLERGY":
      return ingText ? `Dị ứng: ${ingText}` : "Dị ứng hoạt chất";
    case "DUPLICATE_INGREDIENT":
      return ingText ? `Trùng hoạt chất: ${ingText}` : "Trùng hoạt chất";
    case "OVERDOSE":
      return ingText ? `Quá liều: ${ingText}` : "Quá liều trong ngày";
    case "NEAR_MAX_DOSE":
      return ingText ? `Cận liều tối đa: ${ingText}` : "Cận liều tối đa";
    case "INTERACTION": {
      const pair = alert.involved_ingredients.filter(Boolean).join(" ↔ ");
      const sep =
        alert.min_separation_hours && alert.min_separation_hours > 0
          ? ` (cách ≥ ${alert.min_separation_hours}h)`
          : "";
      return pair ? `Tương tác: ${pair}${sep}` : `Tương tác thuốc${sep}`;
    }
    case "PEDIATRIC_WEIGHT":
      if (alert.id.startsWith("PED_CRIT_")) {
        return ingText
          ? `Tuổi: không dùng cho trẻ em (${ingText})`
          : "Tuổi: không dùng cho trẻ em";
      }
      if (alert.id.startsWith("PED_DOSE_")) {
        return "Tuổi/cân nặng: quá liều 1 lần cho trẻ";
      }
      return "Tuổi: cần tính liều theo cân nặng trẻ em";
    case "PREGNANCY_LACTATION":
      if (alert.id.startsWith("PREG_")) {
        return ingText ? `Thai kỳ: kỵ ${ingText}` : "Thai kỳ: cần tránh dùng";
      }
      return ingText ? `Cho con bú: lưu ý ${ingText}` : "Cho con bú: cần lưu ý";
    case "ORGAN_IMPAIRMENT":
      if (alert.id.startsWith("LIVER_")) {
        return ingText ? `Bệnh gan: lưu ý ${ingText}` : "Bệnh gan: cần lưu ý";
      }
      return ingText ? `Bệnh thận: lưu ý ${ingText}` : "Bệnh thận: cần lưu ý";
    case "CHRONIC_DISEASE":
      if (alert.id.startsWith("CHRONIC_STOMACH_")) {
        return ingText ? `Dạ dày: kỵ ${ingText}` : "Dạ dày: cần tránh dùng";
      }
      return ingText
        ? `Tim mạch/huyết áp: lưu ý ${ingText}`
        : "Tim mạch/huyết áp: cần lưu ý";
    default:
      return alert.title;
  }
}

export function classifyUnmatchedOutsideText(
  _rawName: string,
): OutsideDrugClassification {
  void _rawName;
  return {
    code: "UNVERIFIABLE",
    label: OUTSIDE_BADGE_LABELS.UNVERIFIABLE,
    shortReason: "Ngoài danh mục đối chiếu",
    reasons: ["Ngoài danh mục đối chiếu"],
    alerts: [],
    ingredientSummary: "",
  };
}

export interface ClassifyCatalogDrugInput {
  drug: Drug;
  patient: OutsideClassifierPatient;
  existingPrescriptionItems: SafetyEngineItem[];
  addedOutsideItems: SafetyEngineItem[];
  drugs: Drug[];
  ingredients: ActiveIngredient[];
  drugIngredients: DrugIngredient[];
  interactions: IngredientInteraction[];
  currentYear?: number;
  candidateDoseOverride?: {
    dose_units_per_take: number;
    doses_per_day: number;
  };
}

/**
 * Đánh giá 1 thuốc trong danh mục bằng safety-engine.ts (không sửa safety-engine.ts).
 * Dùng candidateId giả lập để tránh safety-engine.ts gộp cùng drug_id làm sót cảnh báo trùng hoạt chất.
 */
export function classifyCatalogDrugForOutsideCheck(
  input: ClassifyCatalogDrugInput,
): OutsideDrugClassification {
  const ingredientById = new Map<string, ActiveIngredient>(
    input.ingredients.map((i) => [i.id, i]),
  );
  const rawComponents = input.drugIngredients.filter(
    (di) => di.drug_id === input.drug.id,
  );

  if (
    rawComponents.length === 0 ||
    rawComponents.some((c) => !ingredientById.has(c.ingredient_id))
  ) {
    return {
      code: "UNVERIFIABLE",
      label: OUTSIDE_BADGE_LABELS.UNVERIFIABLE,
      shortReason: "Thiếu dữ liệu hoạt chất",
      reasons: ["Thiếu dữ liệu hoạt chất"],
      alerts: [],
      ingredientSummary: "",
    };
  }

  const ingredientSummary = buildIngredientSummary(
    rawComponents.map((c) => ({
      name: ingredientById.get(c.ingredient_id)!.name,
      amount_mg: Number(c.amount_mg),
    })),
  );

  const hasMissingMaxDose = rawComponents.some(
    (c) => !(Number(ingredientById.get(c.ingredient_id)?.max_daily_mg) > 0),
  );

  const candidateId = `__outside_candidate__:${input.drug.id}`;
  const candidateBrand = `${input.drug.brand_name} [ứng viên]`;
  const candidateDrug: Drug = {
    ...input.drug,
    id: candidateId,
    brand_name: candidateBrand,
  };
  const candidateComponents: DrugIngredient[] = rawComponents.map((c) => ({
    drug_id: candidateId,
    ingredient_id: c.ingredient_id,
    amount_mg: Number(c.amount_mg),
  }));

  const defaultDoses = Math.min(
    4,
    Math.max(1, Number(input.drug.default_doses_per_day) || 2),
  );
  const candidateItem: SafetyEngineItem = {
    drug_id: candidateId,
    dose_units_per_take: input.candidateDoseOverride?.dose_units_per_take ?? 1,
    doses_per_day: input.candidateDoseOverride?.doses_per_day ?? defaultDoses,
    days_supply: 3,
  };

  const evaluation = evaluatePrescriptionSafety({
    patient: input.patient ?? NO_PATIENT_PLACEHOLDER,
    items: [
      ...input.existingPrescriptionItems,
      ...input.addedOutsideItems,
      candidateItem,
    ],
    drugs: [...input.drugs, candidateDrug],
    ingredients: input.ingredients,
    drugIngredients: [...input.drugIngredients, ...candidateComponents],
    interactions: input.interactions,
    currentYear: input.currentYear,
  });

  const relevantAlerts = evaluation.safety_report.alerts.filter(
    (alert) =>
      alert.involved_drugs.includes(candidateBrand) ||
      (input.patient !== null && alert.involved_drugs.length === 0),
  );

  const severityOrder: Record<SafetyAlert["severity"], number> = {
    CRITICAL: 0,
    WARNING: 1,
    MILD: 2,
  };
  const sortedAlerts = [...relevantAlerts].sort(
    (a, b) => severityOrder[a.severity] - severityOrder[b.severity],
  );

  const uniqueReasons: string[] = [];
  for (const alert of sortedAlerts) {
    const short = formatShortAlertReason(alert);
    if (!uniqueReasons.includes(short)) {
      uniqueReasons.push(short);
    }
  }

  const hasCritical = sortedAlerts.some((a) => a.severity === "CRITICAL");
  const hasCaution = sortedAlerts.some(
    (a) => a.severity === "WARNING" || a.severity === "MILD",
  );

  if (hasCritical) {
    return {
      code: "DANGER",
      label: OUTSIDE_BADGE_LABELS.DANGER,
      shortReason: uniqueReasons.slice(0, 2).join(" · ") || null,
      reasons: uniqueReasons,
      alerts: sortedAlerts,
      ingredientSummary,
    };
  }

  if (hasCaution) {
    return {
      code: "CAUTION",
      label: OUTSIDE_BADGE_LABELS.CAUTION,
      shortReason: uniqueReasons.slice(0, 2).join(" · ") || null,
      reasons: uniqueReasons,
      alerts: sortedAlerts,
      ingredientSummary,
    };
  }

  // Quy tắc bắt buộc: chưa chọn bệnh nhân thì KHÔNG gắn "Chưa thấy cảnh báo"
  if (input.patient === null) {
    return {
      code: "UNVERIFIABLE",
      label: OUTSIDE_BADGE_LABELS.UNVERIFIABLE,
      shortReason: "Chưa chọn bệnh nhân",
      reasons: ["Chưa chọn bệnh nhân"],
      alerts: [],
      ingredientSummary,
    };
  }

  if (hasMissingMaxDose) {
    return {
      code: "UNVERIFIABLE",
      label: OUTSIDE_BADGE_LABELS.UNVERIFIABLE,
      shortReason: "Thiếu dữ liệu ngưỡng liều",
      reasons: ["Thiếu dữ liệu ngưỡng liều"],
      alerts: [],
      ingredientSummary,
    };
  }

  return {
    code: "NO_WARNING",
    label: OUTSIDE_BADGE_LABELS.NO_WARNING,
    shortReason: null,
    reasons: [],
    alerts: [],
    ingredientSummary,
  };
}

export interface EvaluateCatalogSearchInput {
  catalogDrugs: Drug[];
  ingredients: ActiveIngredient[];
  drugIngredients: DrugIngredient[];
  interactions: IngredientInteraction[];
  patient: OutsideClassifierPatient;
  existingPrescriptionItems: SafetyEngineItem[];
  addedOutsideItems: SafetyEngineItem[];
  query: string;
  filterTab: OutsideFilterTab;
  currentYear?: number;
}

/**
 * Đánh giá và lọc trên TOÀN BỘ danh mục thuốc theo nhãn và từ khóa không dấu.
 */
export function evaluateCatalogForOutsideSearch(
  input: EvaluateCatalogSearchInput,
): OutsideCatalogSearchResult {
  const ingredientById = new Map<string, ActiveIngredient>(
    input.ingredients.map((i) => [i.id, i]),
  );

  const counts: Record<OutsideFilterTab, number> = {
    ALL: 0,
    DANGER: 0,
    CAUTION: 0,
    NO_WARNING: 0,
    UNVERIFIABLE: 0,
  };

  const items: EvaluatedOutsideCatalogDrug[] = input.catalogDrugs.map((drug) => {
    const linked = input.drugIngredients
      .filter((di) => di.drug_id === drug.id)
      .map((di) => {
        const ing = ingredientById.get(di.ingredient_id);
        if (!ing) return null;
        return {
          id: ing.id,
          code: ing.code,
          name: ing.name,
          amount_mg: Number(di.amount_mg),
        };
      })
      .filter(
        (
          x,
        ): x is { id: string; code: string; name: string; amount_mg: number } =>
          x !== null,
      );

    const classification = classifyCatalogDrugForOutsideCheck({
      drug,
      patient: input.patient,
      existingPrescriptionItems: input.existingPrescriptionItems,
      addedOutsideItems: input.addedOutsideItems,
      drugs: input.catalogDrugs,
      ingredients: input.ingredients,
      drugIngredients: input.drugIngredients,
      interactions: input.interactions,
      currentYear: input.currentYear,
    });

    counts.ALL += 1;
    counts[classification.code] += 1;

    const searchIndex = normalizeViSearch(
      [
        drug.brand_name,
        drug.code,
        ...linked.flatMap((i) => [i.name, i.code]),
      ].join(" "),
    );

    return {
      drug,
      ingredients: linked,
      ingredientSummary: classification.ingredientSummary,
      searchIndex,
      classification,
    };
  });

  const queryTokens = normalizeViSearch(input.query)
    .split(/\s+/)
    .filter(Boolean);
  const filtered = items.filter((entry) => {
    if (
      input.filterTab !== "ALL" &&
      entry.classification.code !== input.filterTab
    ) {
      return false;
    }
    if (
      queryTokens.length > 0 &&
      !queryTokens.every((token) => entry.searchIndex.includes(token))
    ) {
      return false;
    }
    return true;
  });

  return { items, filtered, counts };
}
