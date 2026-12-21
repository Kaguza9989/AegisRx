import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { getMonographByDrugCode } from "@/lib/clinical/formulary-monographs";
import { getVietnamTodayInfo } from "@/lib/db-server";
import { isMissingSchemaError } from "@/lib/schema-compat";
import type {
  ActiveIngredient,
  Drug,
  DrugDetailPayload,
  DrugIngredient,
  DrugReviewStatus,
  EnrichedDrugCatalogItem,
  EnrichedDrugIngredient,
  EnrichedDrugInteraction,
  IngredientInteraction,
  InventoryBatch,
} from "@/lib/types";

export const DRUG_REVIEW_ENTITY_TYPE = "drug_pharmacist_review";

interface DrugExtendedRow extends Drug {
  indications?: string | null;
  dosage_guide?: string | null;
  contraindications?: string | null;
  side_effects?: string | null;
  reference_source?: string | null;
  review_status?: DrugReviewStatus | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
}

interface ReviewOverrideEntry {
  review_status: DrugReviewStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}

const BASE_DRUG_COLUMNS =
  "id, clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global, created_at";
const EXTENDED_DRUG_COLUMNS = `${BASE_DRUG_COLUMNS}, indications, dosage_guide, contraindications, side_effects, reference_source, review_status, reviewed_by, reviewed_at, review_note`;

async function fetchDrugsRaw(
  db: SupabaseClient,
  clinicId?: string,
): Promise<DrugExtendedRow[]> {
  const buildQuery = (columns: string, isGlobalOnly: boolean) => {
    let q = db.from("drugs").select(columns);
    if (isGlobalOnly) {
      q = q.eq("is_global", true);
    } else if (clinicId) {
      q = q.eq("clinic_id", clinicId);
    }
    return q;
  };

  let globalRes = await buildQuery(EXTENDED_DRUG_COLUMNS, true);
  if (globalRes.error && isMissingSchemaError(globalRes.error)) {
    globalRes = await buildQuery(BASE_DRUG_COLUMNS, true);
  }

  let clinicRows: DrugExtendedRow[] = [];
  if (clinicId) {
    let clinicRes = await buildQuery(EXTENDED_DRUG_COLUMNS, false);
    if (clinicRes.error && isMissingSchemaError(clinicRes.error)) {
      clinicRes = await buildQuery(BASE_DRUG_COLUMNS, false);
    }
    clinicRows = (clinicRes.data ?? []) as unknown as DrugExtendedRow[];
  }

  const byId = new Map<string, DrugExtendedRow>();
  for (const r of (globalRes.data ?? []) as unknown as DrugExtendedRow[]) {
    byId.set(r.id, r);
  }
  for (const r of clinicRows) {
    byId.set(r.id, r);
  }

  return Array.from(byId.values()).sort((a, b) =>
    a.brand_name.localeCompare(b.brand_name, "vi"),
  );
}

async function fetchPharmacistReviews(
  db: SupabaseClient,
  clinicId?: string,
): Promise<Map<string, ReviewOverrideEntry>> {
  const map = new Map<string, ReviewOverrideEntry>();
  if (!clinicId) return map;

  const { data, error } = await db
    .from("audit_logs")
    .select("entity_id, payload, created_at")
    .eq("clinic_id", clinicId)
    .eq("entity_type", DRUG_REVIEW_ENTITY_TYPE)
    .order("created_at", { ascending: true })
    .limit(500);

  if (error || !data) return map;
  for (const row of data as Array<{
    entity_id: string | null;
    payload: Record<string, unknown> | null;
    created_at: string;
  }>) {
    if (!row.entity_id || !row.payload) continue;
    const p = row.payload;
    const status: DrugReviewStatus =
      p.review_status === "VERIFIED" ? "VERIFIED" : "PENDING_REVIEW";
    map.set(row.entity_id, {
      review_status: status,
      reviewed_by:
        typeof p.reviewed_by === "string" ? p.reviewed_by : null,
      reviewed_at:
        typeof p.reviewed_at === "string" ? p.reviewed_at : row.created_at,
      review_note:
        typeof p.review_note === "string" ? p.review_note : null,
    });
  }
  return map;
}

export async function loadEnrichedFormulary(
  db: SupabaseClient,
  clinicId?: string,
): Promise<{
  items: EnrichedDrugCatalogItem[];
  ingredients: ActiveIngredient[];
  drugIngredients: DrugIngredient[];
  interactions: IngredientInteraction[];
}> {
  const { todayStr } = getVietnamTodayInfo();

  const [drugs, ingredientsRes, diRes, interRes, batchesRes, reviewMap] =
    await Promise.all([
      fetchDrugsRaw(db, clinicId),
      db
        .from("active_ingredients")
        .select(
          "id, code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note",
        )
        .order("name", { ascending: true }),
      db.from("drug_ingredients").select("drug_id, ingredient_id, amount_mg"),
      db
        .from("ingredient_interactions")
        .select(
          "id, ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice",
        ),
      clinicId
        ? db
            .from("inventory_batches")
            .select("drug_id, expiry_date, quantity_remaining")
            .eq("clinic_id", clinicId)
            .gt("quantity_remaining", 0)
        : Promise.resolve({ data: [] as unknown[] }),
      fetchPharmacistReviews(db, clinicId),
    ]);

  const ingredients = (ingredientsRes.data ?? []) as ActiveIngredient[];
  const drugIngredients = (diRes.data ?? []) as DrugIngredient[];
  const interactions = (interRes.data ?? []) as IngredientInteraction[];

  const ingById = new Map(ingredients.map((i) => [i.id, i]));
  const diByDrug = new Map<string, EnrichedDrugIngredient[]>();
  for (const di of drugIngredients) {
    const ing = ingById.get(di.ingredient_id);
    if (!ing) continue;
    const arr = diByDrug.get(di.drug_id) ?? [];
    arr.push({
      ingredient_id: ing.id,
      code: ing.code,
      name: ing.name,
      amount_mg: Number(di.amount_mg),
      max_daily_mg: ing.max_daily_mg !== null ? Number(ing.max_daily_mg) : null,
      max_daily_mg_per_kg:
        ing.max_daily_mg_per_kg !== null ? Number(ing.max_daily_mg_per_kg) : null,
      category: ing.category,
      warning_note: ing.warning_note,
    });
    diByDrug.set(di.drug_id, arr);
  }

  const interCountByIng = new Map<string, number>();
  for (const rule of interactions) {
    interCountByIng.set(
      rule.ingredient_a_id,
      (interCountByIng.get(rule.ingredient_a_id) ?? 0) + 1,
    );
    interCountByIng.set(
      rule.ingredient_b_id,
      (interCountByIng.get(rule.ingredient_b_id) ?? 0) + 1,
    );
  }

  const stockByDrug = new Map<string, number>();
  for (const b of (batchesRes.data ?? []) as Pick<
    InventoryBatch,
    "drug_id" | "expiry_date" | "quantity_remaining"
  >[]) {
    if (b.expiry_date >= todayStr) {
      stockByDrug.set(
        b.drug_id,
        (stockByDrug.get(b.drug_id) ?? 0) + Number(b.quantity_remaining),
      );
    }
  }

  const items: EnrichedDrugCatalogItem[] = drugs.map((drug) => {
    const mono = getMonographByDrugCode(drug.code);
    const auditReview = reviewMap.get(drug.id);
    const ings = diByDrug.get(drug.id) ?? [];

    const seenInteractionIds = new Set<string>();
    for (const ing of ings) {
      for (const rule of interactions) {
        if (
          rule.ingredient_a_id === ing.ingredient_id ||
          rule.ingredient_b_id === ing.ingredient_id
        ) {
          seenInteractionIds.add(rule.id);
        }
      }
    }

    const reviewStatus: DrugReviewStatus =
      auditReview?.review_status ??
      drug.review_status ??
      mono?.review_status ??
      "PENDING_REVIEW";
    const reviewedBy =
      auditReview?.reviewed_by ??
      drug.reviewed_by ??
      mono?.reviewed_by ??
      null;
    const reviewedAt =
      auditReview?.reviewed_at ??
      drug.reviewed_at ??
      (reviewStatus === "VERIFIED" ? drug.created_at : null);
    const reviewNote =
      auditReview?.review_note ??
      drug.review_note ??
      mono?.review_note ??
      null;

    return {
      id: drug.id,
      clinic_id: drug.clinic_id,
      code: drug.code,
      brand_name: drug.brand_name,
      dosage_form: drug.dosage_form,
      unit: drug.unit,
      meal_timing: drug.meal_timing,
      default_doses_per_day: drug.default_doses_per_day,
      unit_price: Number(drug.unit_price),
      is_global: drug.is_global,
      created_at: drug.created_at,
      therapeutic_group:
        mono?.therapeutic_group ?? ings[0]?.category ?? "Thuốc kê đơn thông dụng",
      indications: drug.indications ?? mono?.indications ?? null,
      dosage_guide: drug.dosage_guide ?? mono?.dosage_guide ?? null,
      contraindications:
        drug.contraindications ?? mono?.contraindications ?? null,
      side_effects: drug.side_effects ?? mono?.side_effects ?? null,
      reference_source:
        drug.reference_source ??
        mono?.reference_source ??
        "Tờ hướng dẫn sử dụng thuốc được Bộ Y tế phê duyệt",
      review_status: reviewStatus,
      reviewed_by: reviewedBy,
      reviewed_at: reviewedAt,
      review_note: reviewNote,
      ingredients: ings,
      interactions_count: seenInteractionIds.size,
      available_stock: clinicId ? (stockByDrug.get(drug.id) ?? 0) : null,
    };
  });

  return { items, ingredients, drugIngredients, interactions };
}

export async function loadDrugMonographByCode(
  db: SupabaseClient,
  code: string,
  clinicId?: string,
): Promise<DrugDetailPayload | null> {
  const targetCode = code.trim().toUpperCase();
  if (!targetCode) return null;

  const formulary = await loadEnrichedFormulary(db, clinicId);
  const found = formulary.items.find(
    (d) => d.code.toUpperCase() === targetCode,
  );
  if (!found) return null;

  const ingById = new Map(formulary.ingredients.map((i) => [i.id, i]));
  const drugById = new Map(formulary.items.map((d) => [d.id, d]));

  const brandsByIngId = new Map<string, string[]>();
  for (const di of formulary.drugIngredients) {
    const drug = drugById.get(di.drug_id);
    if (!drug) continue;
    const list = brandsByIngId.get(di.ingredient_id) ?? [];
    if (!list.includes(drug.brand_name)) {
      list.push(drug.brand_name);
    }
    brandsByIngId.set(di.ingredient_id, list);
  }

  const drugIngIdSet = new Set(found.ingredients.map((i) => i.ingredient_id));
  const detailInteractions: EnrichedDrugInteraction[] = [];
  const seen = new Set<string>();

  for (const rule of formulary.interactions) {
    const hasA = drugIngIdSet.has(rule.ingredient_a_id);
    const hasB = drugIngIdSet.has(rule.ingredient_b_id);
    if (!hasA && !hasB) continue;

    const otherId = hasA ? rule.ingredient_b_id : rule.ingredient_a_id;
    const key = `${rule.id}:${otherId}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const otherIng = ingById.get(otherId);
    if (!otherIng) continue;

    detailInteractions.push({
      id: rule.id,
      other_ingredient_id: otherId,
      other_ingredient_code: otherIng.code,
      other_ingredient_name: otherIng.name,
      severity: rule.severity,
      min_separation_hours:
        rule.min_separation_hours !== null
          ? Number(rule.min_separation_hours)
          : null,
      mechanism: rule.mechanism,
      clinical_advice: rule.clinical_advice,
      related_brand_names: (brandsByIngId.get(otherId) ?? []).slice(0, 5),
    });
  }

  const severityWeight = { SEVERE: 0, MODERATE: 1, MILD: 2 } as const;
  detailInteractions.sort(
    (a, b) => severityWeight[a.severity] - severityWeight[b.severity],
  );

  return {
    ...found,
    interactions: detailInteractions,
  };
}
