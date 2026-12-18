import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { fetchClinicCatalogDrugs, getVietnamTodayInfo } from "@/lib/db-server";
import type {
  ActiveIngredient,
  Drug,
  DrugIngredient,
  IngredientInteraction,
  InventoryBatch,
} from "@/lib/types";

export interface ClinicalReferenceBundle {
  drugs: Drug[];
  ingredients: ActiveIngredient[];
  drugIngredients: DrugIngredient[];
  interactions: IngredientInteraction[];
  availableStockByDrug: Record<string, number>;
  expiredStockByDrug: Record<string, number>;
  todayStr: string;
}

export async function loadClinicalReferenceBundle(
  db: SupabaseClient,
  clinicId: string,
): Promise<ClinicalReferenceBundle> {
  const { todayStr } = getVietnamTodayInfo();

  const [drugs, ingredientsRes, drugIngRes, interactionsRes, batchesRes] =
    await Promise.all([
      fetchClinicCatalogDrugs(db, clinicId),
      db
        .from("active_ingredients")
        .select(
          "id, code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note",
        )
        .order("name", { ascending: true }),
      db
        .from("drug_ingredients")
        .select("drug_id, ingredient_id, amount_mg"),
      db
        .from("ingredient_interactions")
        .select(
          "id, ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice",
        ),
      db
        .from("inventory_batches")
        .select("id, drug_id, expiry_date, quantity_remaining")
        .eq("clinic_id", clinicId)
        .gt("quantity_remaining", 0),
    ]);

  const availableStockByDrug: Record<string, number> = {};
  const expiredStockByDrug: Record<string, number> = {};

  for (const batch of (batchesRes.data ?? []) as Pick<
    InventoryBatch,
    "id" | "drug_id" | "expiry_date" | "quantity_remaining"
  >[]) {
    if (batch.expiry_date > todayStr) {
      availableStockByDrug[batch.drug_id] =
        (availableStockByDrug[batch.drug_id] ?? 0) + Number(batch.quantity_remaining);
    } else {
      expiredStockByDrug[batch.drug_id] =
        (expiredStockByDrug[batch.drug_id] ?? 0) + Number(batch.quantity_remaining);
    }
  }

  return {
    drugs,
    ingredients: (ingredientsRes.data ?? []) as ActiveIngredient[],
    drugIngredients: (drugIngRes.data ?? []) as DrugIngredient[],
    interactions: (interactionsRes.data ?? []) as IngredientInteraction[],
    availableStockByDrug,
    expiredStockByDrug,
    todayStr,
  };
}