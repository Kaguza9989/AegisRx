import type { ActiveIngredient, Drug } from "@/lib/types";

function normalizeVi(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const RETAIL_ALIAS_TO_DRUG_CODE: Array<{ keyword: string; drugCode: string }> = [
  { keyword: "panadol extra", drugCode: "PANADOL_EXTRA" },
  { keyword: "panadol do", drugCode: "PANADOL_EXTRA" },
  { keyword: "panadol", drugCode: "PANADOL_EXTRA" },
  { keyword: "efferalgan", drugCode: "EFFERALGAN_500" },
  { keyword: "hapacol", drugCode: "HAPACOL_650" },
  { keyword: "decolgen", drugCode: "DECOLGEN_FORTE" },
  { keyword: "tiffy", drugCode: "DECOLGEN_FORTE" },
  { keyword: "alaxan", drugCode: "ULTRA_PAIN" },
  { keyword: "brufen", drugCode: "BRUFEN_400" },
  { keyword: "ibuprofen", drugCode: "BRUFEN_400" },
  { keyword: "aspirin", drugCode: "ASPIRIN_81" },
  { keyword: "coumadin", drugCode: "COUMADIN_5" },
  { keyword: "warfarin", drugCode: "COUMADIN_5" },
  { keyword: "losec", drugCode: "LOSEC_20" },
  { keyword: "omeprazole", drugCode: "LOSEC_20" },
  { keyword: "glucophage", drugCode: "GLUCOPHAGE_850" },
  { keyword: "metformin", drugCode: "GLUCOPHAGE_850" },
  { keyword: "amlor", drugCode: "AMLOR_5" },
  { keyword: "amlodipine", drugCode: "AMLOR_5" },
  { keyword: "berlthyrox", drugCode: "BERLTHYROX_100" },
  { keyword: "levothyroxine", drugCode: "BERLTHYROX_100" },
  { keyword: "calcium", drugCode: "CALCIUM_D3" },
  { keyword: "calci", drugCode: "CALCIUM_D3" },
  { keyword: "canxi", drugCode: "CALCIUM_D3" },
  { keyword: "ciprobay", drugCode: "CIPROBAY_500" },
  { keyword: "ciprofloxacin", drugCode: "CIPROBAY_500" },
  { keyword: "augmentin", drugCode: "AUGMENTIN_625" },
  { keyword: "amoxicillin", drugCode: "AUGMENTIN_625" },
  { keyword: "paracetamol", drugCode: "EFFERALGAN_500" },
  { keyword: "acetaminophen", drugCode: "EFFERALGAN_500" },
];

export interface MatchedOutsideDrug {
  matched_drug_id: string | null;
  matched_drug_name: string | null;
  matched_ingredient_names: string[];
}

export function matchMedicineTextToCatalog(
  nameText: string,
  ingredientText: string | null | undefined,
  drugs: Drug[],
  ingredients: ActiveIngredient[],
): MatchedOutsideDrug {
  const combined = normalizeVi(`${nameText} ${ingredientText ?? ""}`);
  if (!combined) {
    return {
      matched_drug_id: null,
      matched_drug_name: null,
      matched_ingredient_names: [],
    };
  }

  const drugByCode = new Map(drugs.map((d) => [d.code.toUpperCase(), d]));

  // 1. So khớp theo từ điển thuốc phổ biến ngoài tiệm
  for (const alias of RETAIL_ALIAS_TO_DRUG_CODE) {
    if (combined.includes(alias.keyword)) {
      const found = drugByCode.get(alias.drugCode);
      if (found) {
        return {
          matched_drug_id: found.id,
          matched_drug_name: found.brand_name,
          matched_ingredient_names: [],
        };
      }
    }
  }

  // 2. So khớp trực tiếp với tên thương mại trong hệ thống
  for (const drug of drugs) {
    const normBrand = normalizeVi(drug.brand_name);
    const firstWord = normBrand.split(" ")[0] ?? "";
    if (
      (normBrand && combined.includes(normBrand)) ||
      (firstWord.length >= 5 && combined.includes(firstWord))
    ) {
      return {
        matched_drug_id: drug.id,
        matched_drug_name: drug.brand_name,
        matched_ingredient_names: [],
      };
    }
  }

  // 3. Nếu chưa khớp thuốc cụ thể thì ghi nhận tên hoạt chất nhận diện được
  const matchedIngNames: string[] = [];
  for (const ing of ingredients) {
    const normCode = normalizeVi(ing.code);
    const normName = normalizeVi(ing.name.split("(")[0] ?? ing.name);
    if (
      (normCode.length >= 5 && combined.includes(normCode)) ||
      (normName.length >= 5 && combined.includes(normName))
    ) {
      matchedIngNames.push(ing.name);
    }
  }

  return {
    matched_drug_id: null,
    matched_drug_name: null,
    matched_ingredient_names: matchedIngNames,
  };
}
