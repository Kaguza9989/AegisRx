import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  PrescribeStation,
  type CatalogDrugView,
  type RecentPrescriptionView,
} from "@/components/prescribe/prescribe-station";
import { getClinicLegalProfile } from "@/lib/clinic-legal";
import { loadClinicalReferenceBundle } from "@/lib/clinical/clinical-data";
import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import { addDaysIso } from "@/lib/prescription-meta";
import { deduplicatePatients } from "@/lib/patient-dedup";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type Patient,
  type Prescription,
} from "@/lib/types";

export const metadata: Metadata = {
  title: "Kê đơn",
};

function PrescribeSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="h-8 w-80 rounded-lg bg-border/60" />
        <div className="h-10 w-44 rounded-lg bg-accent" />
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="card h-[520px] bg-bg p-6 lg:col-span-7" />
        <div className="card h-[520px] bg-bg p-6 lg:col-span-5" />
      </div>
    </div>
  );
}

async function PrescribeDataLoader({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ patientId?: string }>;
}) {
  const [ctx, sp] = await Promise.all([
    getClinicSessionContext(),
    searchParamsPromise,
  ]);
  if (!ctx) {
    redirect("/login");
  }

  const { todayStr, currentYear } = getVietnamTodayInfo();
  const defaultValidUntilStr = addDaysIso(todayStr, 5);

  if (ctx.dbError) {
    return (
      <div className="card border-[#fecaca] bg-critical-bg/40 p-6 text-critical-fg">
        <h1 className="text-lg font-bold">Không thể mở trang Kê đơn</h1>
        <p className="mt-1 text-sm">{ctx.dbError}</p>
      </div>
    );
  }

  const [bundle, patientsRes, prescRes, legalProfile] = await Promise.all([
    loadClinicalReferenceBundle(ctx.db, ctx.clinic.id),
    ctx.db
      .from("patients")
      .select(
        "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
      )
      .eq("clinic_id", ctx.clinic.id)
      .order("created_at", { ascending: false }),
    ctx.db
      .from("prescriptions")
      .select(PRESCRIPTION_PUBLIC_COLUMNS)
      .eq("clinic_id", ctx.clinic.id)
      .order("created_at", { ascending: false })
      .limit(20),
    getClinicLegalProfile(ctx.db, ctx.clinic.id),
  ]);

  const rawPatients = (patientsRes.data ?? []) as Patient[];
  const rawPatientNameMap = new Map(rawPatients.map((p) => [p.id, p.full_name]));
  const patients = deduplicatePatients(rawPatients);
  const patientMap = new Map(patients.map((p) => [p.id, p]));
  const ingMap = new Map(bundle.ingredients.map((i) => [i.id, i]));

  const drugIngByDrug = new Map<
    string,
    Array<{ code: string; name: string; amount_mg: number }>
  >();
  for (const di of bundle.drugIngredients) {
    const ing = ingMap.get(di.ingredient_id);
    if (!ing) continue;
    const arr = drugIngByDrug.get(di.drug_id) ?? [];
    arr.push({
      code: ing.code,
      name: ing.name,
      amount_mg: Number(di.amount_mg),
    });
    drugIngByDrug.set(di.drug_id, arr);
  }

  const catalogDrugs: CatalogDrugView[] = bundle.drugs.map((d) => ({
    ...d,
    available_stock: bundle.availableStockByDrug[d.id] ?? 0,
    expired_stock: bundle.expiredStockByDrug[d.id] ?? 0,
    ingredients: drugIngByDrug.get(d.id) ?? [],
  }));

  const recentPrescriptions: RecentPrescriptionView[] = (
    (prescRes.data ?? []) as Prescription[]
  ).map((p) => ({
    ...p,
    patient_name:
      patientMap.get(p.patient_id)?.full_name ??
      rawPatientNameMap.get(p.patient_id) ??
      "Bệnh nhân",
  }));

  return (
    <PrescribeStation
      patients={patients}
      catalogDrugs={catalogDrugs}
      initialRecentPrescriptions={recentPrescriptions}
      doctors={legalProfile.doctors}
      isClinicVerified={legalProfile.verification_status === "VERIFIED"}
      todayStr={todayStr}
      defaultValidUntilStr={defaultValidUntilStr}
      initialPatientId={sp.patientId}
      currentYear={currentYear}
    />
  );
}

export default function PrescribePage({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string }>;
}) {
  return (
    <Suspense fallback={<PrescribeSkeleton />}>
      <PrescribeDataLoader searchParamsPromise={searchParams} />
    </Suspense>
  );
}
