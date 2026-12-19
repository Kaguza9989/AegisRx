export const CHRONIC_CONDITIONS = [
  "Cao huyết áp",
  "Tiểu đường",
  "Tim mạch",
  "Dạ dày",
  "Hen suyễn",
] as const;

export interface PatientSpecialProfile {
  guardianPhone: string;
  isPregnant: boolean;
  isBreastfeeding: boolean;
  hasLiverDisease: boolean;
  hasKidneyDisease: boolean;
  chronicConditions: string[];
}

export const DEFAULT_PATIENT_PROFILE: PatientSpecialProfile = {
  guardianPhone: "",
  isPregnant: false,
  isBreastfeeding: false,
  hasLiverDisease: false,
  hasKidneyDisease: false,
  chronicConditions: [],
};

const MARKER_REGEX = /\n?\[\[HOSO:(\{[\s\S]*\})\]\]\s*$/;

export function parsePatientProfile(
  rawNotes: string | null | undefined,
): { cleanNotes: string; profile: PatientSpecialProfile } {
  const safeRaw = typeof rawNotes === "string" ? rawNotes : "";
  const match = MARKER_REGEX.exec(safeRaw);
  if (!match) {
    return {
      cleanNotes: safeRaw.trim(),
      profile: { ...DEFAULT_PATIENT_PROFILE, chronicConditions: [] },
    };
  }

  const cleanNotes = safeRaw.slice(0, match.index).trim();
  try {
    const parsed = JSON.parse(match[1]) as Partial<PatientSpecialProfile>;
    return {
      cleanNotes,
      profile: {
        guardianPhone:
          typeof parsed.guardianPhone === "string"
            ? parsed.guardianPhone.trim()
            : "",
        isPregnant: Boolean(parsed.isPregnant),
        isBreastfeeding: Boolean(parsed.isBreastfeeding),
        hasLiverDisease: Boolean(parsed.hasLiverDisease),
        hasKidneyDisease: Boolean(parsed.hasKidneyDisease),
        chronicConditions: Array.isArray(parsed.chronicConditions)
          ? parsed.chronicConditions
              .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
              .map((c) => c.trim())
          : [],
      },
    };
  } catch {
    return {
      cleanNotes,
      profile: { ...DEFAULT_PATIENT_PROFILE, chronicConditions: [] },
    };
  }
}

export function serializePatientNotes(
  cleanNotes: string | null | undefined,
  profile: Partial<PatientSpecialProfile>,
): string {
  const trimmed = (cleanNotes ?? "").replace(MARKER_REGEX, "").trim();
  const normalized: PatientSpecialProfile = {
    guardianPhone: (profile.guardianPhone ?? "").trim(),
    isPregnant: Boolean(profile.isPregnant),
    isBreastfeeding: Boolean(profile.isBreastfeeding),
    hasLiverDisease: Boolean(profile.hasLiverDisease),
    hasKidneyDisease: Boolean(profile.hasKidneyDisease),
    chronicConditions: Array.from(
      new Set(
        (profile.chronicConditions ?? [])
          .map((c) => c.trim())
          .filter(Boolean),
      ),
    ),
  };

  const hasSpecialData =
    normalized.guardianPhone.length > 0 ||
    normalized.isPregnant ||
    normalized.isBreastfeeding ||
    normalized.hasLiverDisease ||
    normalized.hasKidneyDisease ||
    normalized.chronicConditions.length > 0;

  if (!hasSpecialData) {
    return trimmed;
  }

  const serialized = `[[HOSO:${JSON.stringify(normalized)}]]`;
  return trimmed ? `${trimmed}\n${serialized}` : serialized;
}

export function isPediatricOrLowWeight(
  birthYear: number | null | undefined,
  weightKg: number | null | undefined,
  currentYear: number,
): {
  isChildAge: boolean;
  isLowWeight: boolean;
  isPediatric: boolean;
  age: number | null;
} {
  const age =
    typeof birthYear === "number" && birthYear > 1900 && birthYear <= currentYear
      ? currentYear - birthYear
      : null;
  const weight =
    typeof weightKg === "number" && Number.isFinite(weightKg) && weightKg > 0
      ? weightKg
      : null;
  const isChildAge = age !== null && age < 15;
  const isLowWeight = weight !== null && weight < 40;
  return {
    isChildAge,
    isLowWeight,
    isPediatric: isChildAge || isLowWeight,
    age,
  };
}
