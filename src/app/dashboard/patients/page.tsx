import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { PatientsManager } from "@/components/patients/patients-manager";
import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import { deduplicatePatients } from "@/lib/patient-dedup";
import type { ActiveIngredient, Patient } from "@/lib/types";

export const metadata: Metadata = {
  title: "Bệnh nhân",
};

function PatientsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="h-8 w-72 rounded-lg bg-border/60" />
        <div className="h-10 w-44 rounded-lg bg-accent" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="card h-24 bg-bg p-4" />
        ))}
      </div>
      <div className="card h-72 bg-bg p-6" />
    </div>
  );
}

async function PatientsDataLoader() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    redirect("/login");
  }

  const { currentYear } = getVietnamTodayInfo();

  let patients: Patient[] = [];
  let activeIngredients: ActiveIngredient[] = [];
  let errorMessage = ctx.dbError;

  if (!errorMessage) {
    const [patientsRes, ingredientsRes] = await Promise.all([
      ctx.db
        .from("patients")
        .select(
          "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
        )
        .eq("clinic_id", ctx.clinic.id)
        .order("created_at", { ascending: false }),
      ctx.db
        .from("active_ingredients")
        .select(
          "id, code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note",
        )
        .order("name", { ascending: true }),
    ]);

    if (patientsRes.error) {
      errorMessage = `Không thể tải danh sách bệnh nhân: ${patientsRes.error.message}`;
    } else {
      patients = deduplicatePatients((patientsRes.data ?? []) as Patient[]);
    }

    if (!ingredientsRes.error) {
      activeIngredients = (ingredientsRes.data ?? []) as ActiveIngredient[];
    }
  }

  return (
    <PatientsManager
      initialPatients={patients}
      activeIngredients={activeIngredients}
      currentYear={currentYear}
      dbError={errorMessage}
    />
  );
}

export default function PatientsPage() {
  return (
    <Suspense fallback={<PatientsSkeleton />}>
      <PatientsDataLoader />
    </Suspense>
  );
}
