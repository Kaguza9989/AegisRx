import assert from "node:assert/strict";
import test from "node:test";

import {
  OUTSIDE_BADGE_LABELS,
  OUTSIDE_FILTER_LABELS,
  classifyCatalogDrugForOutsideCheck,
  classifyUnmatchedOutsideText,
  evaluateCatalogForOutsideSearch,
  normalizeViSearch,
} from "@/lib/clinical/outside-drug-classifier";
import {
  FORMULARY_DRUGS,
  FORMULARY_INGREDIENTS,
  FORMULARY_INTERACTIONS,
} from "@/lib/clinical/formulary-catalog";
import type {
  ActiveIngredient,
  Drug,
  DrugIngredient,
  IngredientInteraction,
  Patient,
} from "@/lib/types";

function buildCatalogFixtures(): {
  drugs: Drug[];
  ingredients: ActiveIngredient[];
  drugIngredients: DrugIngredient[];
  interactions: IngredientInteraction[];
  drugByCode: Map<string, Drug>;
} {
  const ingredients: ActiveIngredient[] = FORMULARY_INGREDIENTS.map((ing) => ({
    id: `ing-${ing.code}`,
    code: ing.code,
    name: ing.name,
    max_daily_mg: ing.max_daily_mg,
    max_daily_mg_per_kg: ing.max_daily_mg_per_kg,
    category: ing.category,
    warning_note: ing.warning_note,
  }));
  const ingIdByCode = new Map(ingredients.map((i) => [i.code, i.id]));

  const drugs: Drug[] = FORMULARY_DRUGS.map((d) => ({
    id: `drug-${d.code}`,
    clinic_id: null,
    code: d.code,
    brand_name: d.brand_name,
    dosage_form: d.dosage_form,
    unit: d.unit,
    meal_timing: d.meal_timing,
    default_doses_per_day: d.default_doses_per_day,
    unit_price: d.unit_price,
    is_global: true,
    created_at: "2026-01-01T00:00:00Z",
  }));
  const drugByCode = new Map(drugs.map((d) => [d.code, d]));

  const drugIngredients: DrugIngredient[] = [];
  for (const d of FORMULARY_DRUGS) {
    for (const part of d.ingredients) {
      const ingId = ingIdByCode.get(part.code);
      if (!ingId) continue;
      drugIngredients.push({
        drug_id: `drug-${d.code}`,
        ingredient_id: ingId,
        amount_mg: part.amount_mg,
      });
    }
  }

  const interactions: IngredientInteraction[] = FORMULARY_INTERACTIONS.flatMap(
    (rule, idx) => {
      const aId = ingIdByCode.get(rule.ingredient_a_code);
      const bId = ingIdByCode.get(rule.ingredient_b_code);
      if (!aId || !bId) return [];
      return [
        {
          id: `int-${idx}`,
          ingredient_a_id: aId,
          ingredient_b_id: bId,
          severity: rule.severity,
          min_separation_hours: rule.min_separation_hours,
          mechanism: rule.mechanism,
          clinical_advice: rule.clinical_advice,
        },
      ];
    },
  );

  return { drugs, ingredients, drugIngredients, interactions, drugByCode };
}

function makePatient(overrides: Partial<Patient> = {}): Patient {
  return {
    id: "pat-test-1",
    clinic_id: "clinic-test-1",
    full_name: "Nguyễn Văn An",
    birth_year: 1988,
    weight_kg: 65,
    phone: "0900000001",
    allergies: [],
    notes: null,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

test("normalizeViSearch handles Vietnamese accents, case, and đ/Đ", () => {
  assert.equal(normalizeViSearch("Panadol Đỏ"), "panadol do");
  assert.equal(normalizeViSearch("Đường huyết thấp"), "duong huyet thap");
  assert.equal(normalizeViSearch("  ACID CLAVULANIC "), "acid clavulanic");
});

test("dị ứng: flags Augmentin 625mg as Nguy hiểm with Amoxicillin reason", () => {
  const fx = buildCatalogFixtures();
  const augmentin = fx.drugByCode.get("AUGMENTIN_625")!;
  const patient = makePatient({ allergies: ["AMOXICILLIN"] });

  const result = classifyCatalogDrugForOutsideCheck({
    drug: augmentin,
    patient,
    existingPrescriptionItems: [],
    addedOutsideItems: [],
    drugs: fx.drugs,
    ingredients: fx.ingredients,
    drugIngredients: fx.drugIngredients,
    interactions: fx.interactions,
    currentYear: 2026,
  });

  assert.equal(result.code, "DANGER");
  assert.equal(result.label, "Nguy hiểm");
  assert.ok(result.shortReason?.includes("Dị ứng"));
  assert.ok(result.shortReason?.includes("Amoxicillin"));
});

test("trùng hoạt chất & quá liều: detects Paracetamol duplication (including same drug_id) and overdose", () => {
  const fx = buildCatalogFixtures();
  const efferalgan = fx.drugByCode.get("EFFERALGAN_500")!;
  const panadol = fx.drugByCode.get("PANADOL_EXTRA")!;
  const patient = makePatient();

  // Đang uống Efferalgan 1v x 2 lần/ngày (1.000 mg/ngày)
  const dupDifferentBrand = classifyCatalogDrugForOutsideCheck({
    drug: panadol,
    patient,
    existingPrescriptionItems: [
      {
        drug_id: efferalgan.id,
        dose_units_per_take: 1,
        doses_per_day: 2,
        days_supply: 3,
      },
    ],
    addedOutsideItems: [],
    drugs: fx.drugs,
    ingredients: fx.ingredients,
    drugIngredients: fx.drugIngredients,
    interactions: fx.interactions,
    currentYear: 2026,
  });

  assert.equal(dupDifferentBrand.code, "CAUTION");
  assert.equal(dupDifferentBrand.label, "Thận trọng");
  assert.ok(dupDifferentBrand.shortReason?.includes("Trùng hoạt chất"));
  assert.ok(dupDifferentBrand.shortReason?.includes("Paracetamol"));

  // Cùng drug_id Efferalgan vẫn phải phát hiện trùng hoạt chất
  const dupSameDrug = classifyCatalogDrugForOutsideCheck({
    drug: efferalgan,
    patient,
    existingPrescriptionItems: [
      {
        drug_id: efferalgan.id,
        dose_units_per_take: 1,
        doses_per_day: 2,
        days_supply: 3,
      },
    ],
    addedOutsideItems: [],
    drugs: fx.drugs,
    ingredients: fx.ingredients,
    drugIngredients: fx.drugIngredients,
    interactions: fx.interactions,
    currentYear: 2026,
  });
  assert.equal(dupSameDrug.code, "CAUTION");
  assert.ok(dupSameDrug.shortReason?.includes("Trùng hoạt chất"));

  // Đang uống 2v x 3 lần/ngày (3.000 mg/ngày) + thêm Panadol Extra mặc định 3v/ngày (1.500 mg) => 4.500 mg > 4.000 mg => Nguy hiểm
  const overdose = classifyCatalogDrugForOutsideCheck({
    drug: panadol,
    patient,
    existingPrescriptionItems: [
      {
        drug_id: efferalgan.id,
        dose_units_per_take: 2,
        doses_per_day: 3,
        days_supply: 3,
      },
    ],
    addedOutsideItems: [],
    drugs: fx.drugs,
    ingredients: fx.ingredients,
    drugIngredients: fx.drugIngredients,
    interactions: fx.interactions,
    currentYear: 2026,
  });
  assert.equal(overdose.code, "DANGER");
  assert.ok(overdose.shortReason?.includes("Quá liều"));
});

test("thuốc lạ & thiếu dữ liệu: always returns Chưa kiểm tra được", () => {
  const fx = buildCatalogFixtures();
  const unmatched = classifyUnmatchedOutsideText("Thuốc gia truyền X");
  assert.equal(unmatched.code, "UNVERIFIABLE");
  assert.equal(unmatched.label, "Chưa kiểm tra được");
  assert.equal(unmatched.shortReason, "Ngoài danh mục đối chiếu");

  const orphanDrug: Drug = {
    id: "drug-orphan",
    clinic_id: null,
    code: "ORPHAN_UNKNOWN",
    brand_name: "Thuốc thiếu hoạt chất",
    dosage_form: "Viên nén",
    unit: "viên",
    meal_timing: "ANYTIME",
    default_doses_per_day: 2,
    unit_price: 1000,
    is_global: true,
    created_at: "2026-01-01T00:00:00Z",
  };
  const missingData = classifyCatalogDrugForOutsideCheck({
    drug: orphanDrug,
    patient: makePatient(),
    existingPrescriptionItems: [],
    addedOutsideItems: [],
    drugs: [...fx.drugs, orphanDrug],
    ingredients: fx.ingredients,
    drugIngredients: fx.drugIngredients,
    interactions: fx.interactions,
    currentYear: 2026,
  });
  assert.equal(missingData.code, "UNVERIFIABLE");
  assert.equal(missingData.label, "Chưa kiểm tra được");
  assert.equal(missingData.shortReason, "Thiếu dữ liệu hoạt chất");
});

test("tương tác & tuổi trẻ nhỏ: flags Warfarin + Ibuprofen and pediatric Aspirin", () => {
  const fx = buildCatalogFixtures();
  const warfarin = fx.drugByCode.get("COUMADIN_5")!;
  const brufen = fx.drugByCode.get("BRUFEN_400")!;
  const aspirin = fx.drugByCode.get("ASPIRIN_81")!;

  const interactionResult = classifyCatalogDrugForOutsideCheck({
    drug: brufen,
    patient: makePatient(),
    existingPrescriptionItems: [
      {
        drug_id: warfarin.id,
        dose_units_per_take: 1,
        doses_per_day: 1,
        days_supply: 14,
      },
    ],
    addedOutsideItems: [],
    drugs: fx.drugs,
    ingredients: fx.ingredients,
    drugIngredients: fx.drugIngredients,
    interactions: fx.interactions,
    currentYear: 2026,
  });
  assert.equal(interactionResult.code, "DANGER");
  assert.ok(interactionResult.shortReason?.includes("Tương tác"));

  const child = makePatient({ birth_year: 2020, weight_kg: 20 });
  const pediatricResult = classifyCatalogDrugForOutsideCheck({
    drug: aspirin,
    patient: child,
    existingPrescriptionItems: [],
    addedOutsideItems: [],
    drugs: fx.drugs,
    ingredients: fx.ingredients,
    drugIngredients: fx.drugIngredients,
    interactions: fx.interactions,
    currentYear: 2026,
  });
  assert.equal(pediatricResult.code, "DANGER");
  assert.ok(pediatricResult.shortReason?.includes("Tuổi"));
});

test("chưa chọn bệnh nhân: never assigns Chưa thấy cảnh báo, and search works accent-insensitively", () => {
  const fx = buildCatalogFixtures();
  const searchNoPatient = evaluateCatalogForOutsideSearch({
    catalogDrugs: fx.drugs,
    ingredients: fx.ingredients,
    drugIngredients: fx.drugIngredients,
    interactions: fx.interactions,
    patient: null,
    existingPrescriptionItems: [],
    addedOutsideItems: [],
    query: "panadol do",
    filterTab: "ALL",
    currentYear: 2026,
  });

  assert.equal(searchNoPatient.counts.NO_WARNING, 0);
  assert.ok(searchNoPatient.counts.UNVERIFIABLE > 0);
  assert.equal(
    searchNoPatient.counts.DANGER +
      searchNoPatient.counts.CAUTION +
      searchNoPatient.counts.NO_WARNING +
      searchNoPatient.counts.UNVERIFIABLE,
    fx.drugs.length,
  );
  // Các thuốc không có cảnh báo liều/tương tác bắt buộc phải là "Chưa kiểm tra được" khi chưa chọn bệnh nhân
  for (const item of searchNoPatient.items) {
    if (item.classification.alerts.length === 0) {
      assert.equal(item.classification.code, "UNVERIFIABLE");
      assert.equal(item.classification.shortReason, "Chưa chọn bệnh nhân");
    }
  }
  assert.ok(
    searchNoPatient.filtered.some((x) => x.drug.code === "PANADOL_EXTRA"),
  );

  // Tìm theo hoạt chất không dấu
  const byIngredient = evaluateCatalogForOutsideSearch({
    catalogDrugs: fx.drugs,
    ingredients: fx.ingredients,
    drugIngredients: fx.drugIngredients,
    interactions: fx.interactions,
    patient: makePatient({ allergies: ["AMOXICILLIN"] }),
    existingPrescriptionItems: [],
    addedOutsideItems: [],
    query: "acid clavulanic",
    filterTab: "DANGER",
    currentYear: 2026,
  });
  assert.ok(byIngredient.filtered.some((x) => x.drug.code === "AUGMENTIN_625"));

  // Đảm bảo không có chữ "an toàn" trong bất kỳ nhãn hay lý do nào
  for (const label of [
    ...Object.values(OUTSIDE_BADGE_LABELS),
    ...Object.values(OUTSIDE_FILTER_LABELS),
  ]) {
    assert.ok(!label.toLowerCase().includes("an toàn"));
  }
  for (const item of searchNoPatient.items) {
    assert.ok(!item.classification.label.toLowerCase().includes("an toàn"));
    assert.ok(
      !(item.classification.shortReason ?? "")
        .toLowerCase()
        .includes("an toàn"),
    );
  }
});
