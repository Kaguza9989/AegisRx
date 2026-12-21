import {
  FORMULARY_DRUGS,
  type CatalogDrugSeed,
} from "./formulary-catalog";

export interface DrugMonographMeta {
  therapeutic_group: string;
  indications: string;
  dosage_guide: string;
  contraindications: string;
  side_effects: string;
  reference_source: string;
  review_status: "VERIFIED" | "PENDING_REVIEW";
  reviewed_by: string | null;
  review_note: string | null;
}

const MONOGRAPH_BY_CODE = new Map<string, DrugMonographMeta>(
  FORMULARY_DRUGS.map((d: CatalogDrugSeed) => [
    d.code.toUpperCase(),
    {
      therapeutic_group: d.therapeutic_group,
      indications: d.indications,
      dosage_guide: d.dosage_guide,
      contraindications: d.contraindications,
      side_effects: d.side_effects,
      reference_source: d.reference_source,
      review_status: d.review_status,
      reviewed_by: d.reviewed_by,
      review_note: d.review_note,
    },
  ]),
);

export const THERAPEUTIC_GROUPS = Array.from(
  new Set(FORMULARY_DRUGS.map((d) => d.therapeutic_group)),
);

export function getMonographByDrugCode(
  code: string | null | undefined,
): DrugMonographMeta | null {
  if (!code) return null;
  return MONOGRAPH_BY_CODE.get(code.trim().toUpperCase()) ?? null;
}
