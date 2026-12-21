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
import {
  addDaysIso,
  extractPrescriptionMeta,
  getCheckinKey,
  sanitizeSafetyReportForClient,
  type DoseCheckinRecord,
  type DosePeriod,
} from "@/lib/prescription-meta";
import { deduplicatePatients } from "@/lib/patient-dedup";
import { computePrescriptionAdherenceSummary } from "@/lib/reminders/adherence";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type Patient,
  type Prescription,
  type PrescriptionItem,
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
  searchParamsPromise: Promise<{ patientId?: string; drugCode?: string }>;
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

  const rawPrescs = (prescRes.data ?? []) as Prescription[];
  const rxIds = rawPrescs.map((r) => r.id);

  const [rxItemsRes, rxLogsRes] =
    rxIds.length > 0
      ? await Promise.all([
          ctx.db
            .from("prescription_items")
            .select("prescription_id, doses_per_day, days_supply")
            .in("prescription_id", rxIds),
          ctx.db
            .from("prescription_dose_logs")
            .select("prescription_id, dose_date, period, taken, taken_at")
            .in("prescription_id", rxIds),
        ])
      : [{ data: [] as unknown[] }, { data: [] as unknown[] }];

  const itemsByRx = new Map<
    string,
    Array<Pick<PrescriptionItem, "prescription_id" | "doses_per_day" | "days_supply">>
  >();
  for (const it of (rxItemsRes.data ?? []) as Array<
    Pick<PrescriptionItem, "prescription_id" | "doses_per_day" | "days_supply">
  >) {
    const arr = itemsByRx.get(it.prescription_id) ?? [];
    arr.push(it);
    itemsByRx.set(it.prescription_id, arr);
  }

  const logsByRx = new Map<string, Record<string, DoseCheckinRecord>>();
  for (const row of (rxLogsRes.data ?? []) as Array<{
    prescription_id: string;
    dose_date: string;
    period: DosePeriod;
    taken: boolean;
    taken_at: string;
  }>) {
    const map = logsByRx.get(row.prescription_id) ?? {};
    map[getCheckinKey(row.dose_date, row.period)] = {
      taken: Boolean(row.taken),
      taken_at: row.taken_at,
    };
    logsByRx.set(row.prescription_id, map);
  }

  const recentPrescriptions: RecentPrescriptionView[] = rawPrescs.map((p) => {
    const meta = extractPrescriptionMeta(p.safety_report);
    const mergedCheckins: Record<string, DoseCheckinRecord> = {
      ...(meta.dose_checkins ?? {}),
      ...(logsByRx.get(p.id) ?? {}),
    };
    const rxItems = itemsByRx.get(p.id) ?? [];
    const maxPerDay = Math.max(
      1,
      ...rxItems.map((i) => Number(i.doses_per_day) || 1),
    );
    const maxDays = Math.max(
      1,
      ...rxItems.map((i) => Number(i.days_supply) || 1),
    );
    const periods: DosePeriod[] = [];
    if (rxItems.length > 0) {
      if (maxPerDay >= 1) periods.push("MORNING");
      if (maxPerDay >= 3) periods.push("NOON");
      if (maxPerDay >= 2) periods.push("EVENING");
    }
    const adherence = computePrescriptionAdherenceSummary({
      prescriptionId: p.id,
      prescriptionStatus: p.status,
      createdAtIso: p.created_at,
      dispensedAtIso: p.dispensed_at,
      daysSupply: maxDays,
      activePeriods: periods,
      checkins: mergedCheckins,
      timezone: meta.reminder_config?.timezone,
      consentGranted: meta.reminder_config?.is_granted,
      scheduleVersion: meta.reminder_config?.schedule_version ?? 1,
      windowDays: 7,
    });

    return {
      ...p,
      safety_report: sanitizeSafetyReportForClient(p.safety_report),
      patient_name:
        patientMap.get(p.patient_id)?.full_name ??
        rawPatientNameMap.get(p.patient_id) ??
        "Bệnh nhân",
      adherence_percent: adherence.adherence_percent,
      taken_slots: adherence.taken_slots,
      missed_slots: adherence.missed_slots,
      reminder_granted: adherence.consent_granted,
    };
  });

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
      initialDrugCode={sp.drugCode}
      currentYear={currentYear}
    />
  );
}

export default function PrescribePage({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string; drugCode?: string }>;
}) {
  return (
    <Suspense fallback={<PrescribeSkeleton />}>
      <PrescribeDataLoader searchParamsPromise={searchParams} />
    </Suspense>
  );
}
