import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  FORMULARY_DRUGS,
  FORMULARY_INGREDIENTS,
  FORMULARY_INTERACTIONS,
} from "../src/lib/clinical/formulary-catalog.ts";

function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  const text = fs.readFileSync(envPath, "utf8");
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
  return env;
}

function addDaysVietnam(daysDelta) {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  d.setUTCDate(d.getUTCDate() + daysDelta);
  return d.toISOString().slice(0, 10);
}

function isMissingSchemaError(err) {
  if (!err) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

async function main() {
  const env = loadEnv();
  const sb = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );

  console.log(
    `Preparing seed: ${FORMULARY_INGREDIENTS.length} ingredients, ${FORMULARY_DRUGS.length} drugs, ${FORMULARY_INTERACTIONS.length} interactions`,
  );

  // 1. Upsert active_ingredients
  const { data: existingIngs, error: ingErr } = await sb
    .from("active_ingredients")
    .select("id, code");
  if (ingErr) throw new Error(`Read active_ingredients failed: ${ingErr.message}`);
  const ingIdByCode = new Map(existingIngs.map((r) => [r.code.toUpperCase(), r.id]));

  let ingInserted = 0;
  for (const ing of FORMULARY_INGREDIENTS) {
    const key = ing.code.toUpperCase();
    if (ingIdByCode.has(key)) {
      await sb
        .from("active_ingredients")
        .update({
          name: ing.name,
          max_daily_mg: ing.max_daily_mg,
          max_daily_mg_per_kg: ing.max_daily_mg_per_kg,
          category: ing.category,
          warning_note: ing.warning_note,
        })
        .eq("id", ingIdByCode.get(key));
    } else {
      const { data: created, error } = await sb
        .from("active_ingredients")
        .insert({
          code: ing.code,
          name: ing.name,
          max_daily_mg: ing.max_daily_mg,
          max_daily_mg_per_kg: ing.max_daily_mg_per_kg,
          category: ing.category,
          warning_note: ing.warning_note,
        })
        .select("id, code")
        .single();
      if (error) throw new Error(`Insert ingredient ${ing.code} failed: ${error.message}`);
      ingIdByCode.set(key, created.id);
      ingInserted += 1;
    }
  }
  console.log(`active_ingredients synced. Newly inserted: ${ingInserted}, total mapped: ${ingIdByCode.size}`);

  // 2. Check if monograph columns exist on drugs
  const probeMono = await sb.from("drugs").select("id, indications, review_status").limit(1);
  const hasMonographCols = !probeMono.error || !isMissingSchemaError(probeMono.error);
  console.log(`drugs table has extended monograph columns: ${hasMonographCols}`);

  const { data: existingDrugs, error: drugErr } = await sb
    .from("drugs")
    .select("id, code")
    .eq("is_global", true);
  if (drugErr) throw new Error(`Read drugs failed: ${drugErr.message}`);
  const drugIdByCode = new Map(existingDrugs.map((r) => [r.code.toUpperCase(), r.id]));

  let drugsInserted = 0;
  for (const drug of FORMULARY_DRUGS) {
    const key = drug.code.toUpperCase();
    const basePayload = {
      clinic_id: null,
      code: drug.code,
      brand_name: drug.brand_name,
      dosage_form: drug.dosage_form,
      unit: drug.unit,
      meal_timing: drug.meal_timing,
      default_doses_per_day: drug.default_doses_per_day,
      unit_price: drug.unit_price,
      is_global: true,
    };
    const fullPayload = hasMonographCols
      ? {
          ...basePayload,
          indications: drug.indications,
          dosage_guide: drug.dosage_guide,
          contraindications: drug.contraindications,
          side_effects: drug.side_effects,
          reference_source: drug.reference_source,
          review_status: drug.review_status,
          reviewed_by: drug.reviewed_by,
          reviewed_at: drug.review_status === "VERIFIED" ? new Date().toISOString() : null,
          review_note: drug.review_note,
        }
      : basePayload;

    if (drugIdByCode.has(key)) {
      await sb.from("drugs").update(fullPayload).eq("id", drugIdByCode.get(key));
    } else {
      const { data: created, error } = await sb
        .from("drugs")
        .insert(fullPayload)
        .select("id, code")
        .single();
      if (error) throw new Error(`Insert drug ${drug.code} failed: ${error.message}`);
      drugIdByCode.set(key, created.id);
      drugsInserted += 1;
    }
  }
  console.log(`drugs synced. Newly inserted: ${drugsInserted}, total global drugs: ${drugIdByCode.size}`);

  // 3. Upsert drug_ingredients
  const { data: existingDI } = await sb
    .from("drug_ingredients")
    .select("drug_id, ingredient_id");
  const diSet = new Set((existingDI ?? []).map((r) => `${r.drug_id}:${r.ingredient_id}`));

  let diInserted = 0;
  for (const drug of FORMULARY_DRUGS) {
    const drugId = drugIdByCode.get(drug.code.toUpperCase());
    if (!drugId) continue;
    for (const ing of drug.ingredients) {
      const ingId = ingIdByCode.get(ing.code.toUpperCase());
      if (!ingId) {
        console.warn(`Missing ingredient ${ing.code} for drug ${drug.code}`);
        continue;
      }
      const pairKey = `${drugId}:${ingId}`;
      if (!diSet.has(pairKey)) {
        const { error } = await sb.from("drug_ingredients").insert({
          drug_id: drugId,
          ingredient_id: ingId,
          amount_mg: ing.amount_mg,
        });
        if (!error) {
          diSet.add(pairKey);
          diInserted += 1;
        }
      }
    }
  }
  console.log(`drug_ingredients synced. Newly inserted: ${diInserted}, total links: ${diSet.size}`);

  // 4. Upsert ingredient_interactions (bidirectional check)
  const { data: existingInt } = await sb
    .from("ingredient_interactions")
    .select("id, ingredient_a_id, ingredient_b_id");
  const intSet = new Set(
    (existingInt ?? []).map((r) =>
      [r.ingredient_a_id, r.ingredient_b_id].sort().join(":"),
    ),
  );

  let intInserted = 0;
  for (const inter of FORMULARY_INTERACTIONS) {
    const idA = ingIdByCode.get(inter.ingredient_a_code.toUpperCase());
    const idB = ingIdByCode.get(inter.ingredient_b_code.toUpperCase());
    if (!idA || !idB) {
      console.warn(`Missing ingredient for interaction ${inter.ingredient_a_code} <-> ${inter.ingredient_b_code}`);
      continue;
    }
    const pairKey = [idA, idB].sort().join(":");
    if (intSet.has(pairKey)) continue;
    const { error } = await sb.from("ingredient_interactions").insert({
      ingredient_a_id: idA,
      ingredient_b_id: idB,
      severity: inter.severity,
      min_separation_hours: inter.min_separation_hours ?? 0,
      mechanism: inter.mechanism,
      clinical_advice: inter.clinical_advice,
    });
    if (!error) {
      intSet.add(pairKey);
      intInserted += 1;
    } else {
      console.warn(`Interaction insert failed (${inter.ingredient_a_code} <-> ${inter.ingredient_b_code}): ${error.message}`);
    }
  }
  console.log(`ingredient_interactions synced. Newly inserted: ${intInserted}, total pairs: ${intSet.size}`);

  // 5. Seed valid inventory batches for newly added global drugs in existing clinics
  const { data: clinics } = await sb.from("clinics").select("id, name");
  const longExpiry = addDaysVietnam(365);
  let totalBatchesAdded = 0;

  for (const clinic of clinics ?? []) {
    const { data: clinicBatches } = await sb
      .from("inventory_batches")
      .select("drug_id")
      .eq("clinic_id", clinic.id);
    const hasBatchForDrug = new Set((clinicBatches ?? []).map((b) => b.drug_id));

    const toInsert = [];
    for (const drug of FORMULARY_DRUGS) {
      const drugId = drugIdByCode.get(drug.code.toUpperCase());
      if (!drugId || hasBatchForDrug.has(drugId)) continue;
      const cleanCode = drug.code.replace(/[^A-Z0-9]/gi, "").toUpperCase();
      toInsert.push({
        clinic_id: clinic.id,
        drug_id: drugId,
        batch_number: `LOT-${cleanCode}-V1`,
        expiry_date: longExpiry,
        quantity_initial: 150,
        quantity_remaining: 150,
        cost_price: Math.max(500, Math.round(drug.unit_price * 0.7)),
      });
    }
    if (toInsert.length > 0) {
      const { error } = await sb.from("inventory_batches").insert(toInsert);
      if (!error) {
        totalBatchesAdded += toInsert.length;
      } else {
        console.warn(`Batch seed failed for clinic ${clinic.id}: ${error.message}`);
      }
    }
  }
  console.log(`inventory_batches added for new global drugs across ${(clinics ?? []).length} clinics: ${totalBatchesAdded}`);

  // 6. Seed realistic missed doses (taken = false) in existing demo prescriptions if none exist yet
  const { count: missedCount } = await sb
    .from("prescription_dose_logs")
    .select("*", { count: "exact", head: true })
    .eq("taken", false);

  if ((missedCount ?? 0) < 4) {
    const { data: demoRxList } = await sb
      .from("prescriptions")
      .select("id, share_token, code, created_at, safety_report")
      .eq("status", "DISPENSED")
      .order("created_at", { ascending: false })
      .limit(12);

    let missedInserted = 0;
    const yesterday = addDaysVietnam(-1);
    const twoDaysAgo = addDaysVietnam(-2);
    const threeDaysAgo = addDaysVietnam(-3);

    for (const rx of (demoRxList ?? []).slice(0, 6)) {
      if (!rx.share_token) continue;
      const createdDate = new Date(Date.parse(rx.created_at) + 7 * 3600 * 1000)
        .toISOString()
        .slice(0, 10);
      const candidates = [
        { date: threeDaysAgo, period: "EVENING" },
        { date: twoDaysAgo, period: "NOON" },
        { date: yesterday, period: "EVENING" },
      ].filter((c) => c.date >= createdDate);

      if (candidates.length === 0) continue;
      const pick = candidates[0];
      const { error } = await sb
        .from("prescription_dose_logs")
        .upsert(
          {
            prescription_id: rx.id,
            share_token: rx.share_token,
            dose_date: pick.date,
            period: pick.period,
            taken: false,
            taken_at: `${pick.date}T21:00:00+07:00`,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "prescription_id,dose_date,period" },
        );
      if (!error) missedInserted += 1;
    }
    console.log(`Seeded missed-dose demo entries: ${missedInserted}`);
  } else {
    console.log(`Existing missed-dose entries already present: ${missedCount}`);
  }

  console.log("Seed completed successfully.");
}

main().catch((err) => {
  console.error("SEED FAILED:", err);
  process.exit(1);
});
