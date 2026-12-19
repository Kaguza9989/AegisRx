"use client";

import { Baby, HeartPulse, ShieldAlert } from "lucide-react";

import {
  isPediatricOrLowWeight,
  parsePatientProfile,
} from "@/lib/patient-profile";

interface PatientSpecialBadgesProps {
  notes: string | null | undefined;
  birthYear: number | null | undefined;
  weightKg: number | null | undefined;
  currentYear: number;
  showWeightBadge?: boolean;
}

export function PatientSpecialBadges({
  notes,
  birthYear,
  weightKg,
  currentYear,
  showWeightBadge = true,
}: PatientSpecialBadgesProps) {
  const { profile } = parsePatientProfile(notes);
  const ped = isPediatricOrLowWeight(birthYear, weightKg, currentYear);

  const hasAny =
    profile.isPregnant ||
    profile.isBreastfeeding ||
    profile.hasLiverDisease ||
    profile.hasKidneyDisease ||
    profile.chronicConditions.length > 0 ||
    ped.isPediatric;

  if (!hasAny) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {profile.isPregnant ? (
        <span className="badge badge-critical">
          <ShieldAlert className="h-3 w-3" aria-hidden />
          Đang mang thai
        </span>
      ) : null}

      {profile.isBreastfeeding ? (
        <span className="badge badge-warning">
          <Baby className="h-3 w-3" aria-hidden />
          Đang cho con bú
        </span>
      ) : null}

      {profile.hasLiverDisease ? (
        <span className="badge badge-critical">Bệnh gan</span>
      ) : null}

      {profile.hasKidneyDisease ? (
        <span className="badge badge-critical">Bệnh thận</span>
      ) : null}

      {ped.isPediatric && showWeightBadge ? (
        <span className="badge badge-warning">
          Trẻ em{weightKg ? ` · Cân nặng: ${weightKg} kg` : ""}
        </span>
      ) : null}

      {profile.chronicConditions.map((cond) => (
        <span
          key={cond}
          className="badge border border-border-accent bg-surface-highlight text-primary"
        >
          <HeartPulse className="h-3 w-3" aria-hidden />
          {cond}
        </span>
      ))}
    </div>
  );
}
