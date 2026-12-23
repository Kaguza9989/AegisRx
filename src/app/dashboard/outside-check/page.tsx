import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { loadClinicalReferenceBundle } from "@/lib/clinical/clinical-data";
import { OutsideMedicineChecker } from "@/components/outside-check/outside-medicine-checker";
import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import { deduplicatePatients } from "@/lib/patient-dedup";
import type { Patient, Prescription, PrescriptionItem } from "@/lib/types";

export const metadata: Metadata = {
  title: "Kiểm tra thuốc mua ngoài",
};

function CheckerSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-8 w-72 rounded-md bg-border/60" />
      <div className="card h-96 bg-bg p-6" />
    </div>
  );
}

async function OutsideCheckLoader() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.dbError) {
    return (
      <div className="card border-[#fecaca] bg-critical-bg p-6 text-critical-fg">
        <p className="font-bold">Chưa tải được dữ liệu danh mục thuốc</p>
        <p className="mt-1 text-sm">{ctx.dbError}</p>
      </div>
    );
  }

  const { currentYear } = getVietnamTodayInfo();
  const [bundle, patientsRes, prescRes] = await Promise.all([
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
      .select("id, code, patient_id, diagnosis_note")
      .eq("clinic_id", ctx.clinic.id)
      .eq("status", "DISPENSED")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const dedupedPatients = deduplicatePatients(
    (patientsRes.data ?? []) as Patient[],
  );
  const prescriptions = (prescRes.data ?? []) as Pick<
    Prescription,
    "id" | "code" | "patient_id" | "diagnosis_note"
  >[];
  const rxIds = prescriptions.map((rx) => rx.id);

  const prescriptionItemsByRxId: Record<
    string,
    Array<{
      drug_id: string;
      dose_units_per_take: number;
      doses_per_day: number;
      days_supply: number;
    }>
  > = {};

  if (rxIds.length > 0) {
    const rxItemsRes = await ctx.db
      .from("prescription_items")
      .select(
        "prescription_id, drug_id, dose_units_per_take, doses_per_day, days_supply",
      )
      .in("prescription_id", rxIds);

    for (const ri of (rxItemsRes.data ?? []) as Pick<
      PrescriptionItem,
      | "prescription_id"
      | "drug_id"
      | "dose_units_per_take"
      | "doses_per_day"
      | "days_supply"
    >[]) {
      const list = prescriptionItemsByRxId[ri.prescription_id] ?? [];
      list.push({
        drug_id: ri.drug_id,
        dose_units_per_take: Number(ri.dose_units_per_take),
        doses_per_day: Number(ri.doses_per_day),
        days_supply: Number(ri.days_supply),
      });
      prescriptionItemsByRxId[ri.prescription_id] = list;
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Kiểm tra thuốc mua ngoài
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Chụp ảnh vỉ thuốc, hộp thuốc hoặc tìm nhanh theo tên thương mại / hoạt
          chất để đối chiếu với hồ sơ bệnh nhân và đơn thuốc đang uống.
        </p>
      </div>

      <OutsideMedicineChecker
        mode="CLINIC"
        catalogDrugs={bundle.drugs}
        ingredients={bundle.ingredients}
        drugIngredients={bundle.drugIngredients}
        interactions={bundle.interactions}
        patients={dedupedPatients}
        prescriptions={prescriptions}
        prescriptionItemsByRxId={prescriptionItemsByRxId}
        currentYear={currentYear}
      />
    </div>
  );
}

export default function OutsideCheckPage() {
  return (
    <Suspense fallback={<CheckerSkeleton />}>
      <OutsideCheckLoader />
    </Suspense>
  );
}
