import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { OutsideMedicineChecker } from "@/components/outside-check/outside-medicine-checker";
import {
  fetchClinicCatalogDrugs,
  getClinicSessionContext,
} from "@/lib/db-server";
import { deduplicatePatients } from "@/lib/patient-dedup";
import type { Patient, Prescription } from "@/lib/types";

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

  const [drugs, patientsRes, prescRes] = await Promise.all([
    fetchClinicCatalogDrugs(ctx.db, ctx.clinic.id),
    ctx.db
      .from("patients")
      .select("id, full_name, birth_year, weight_kg")
      .eq("clinic_id", ctx.clinic.id)
      .order("created_at", { ascending: false }),
    ctx.db
      .from("prescriptions")
      .select("id, code, patient_id, diagnosis_note")
      .eq("clinic_id", ctx.clinic.id)
      .eq("status", "DISPENSED")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const dedupedPatients = deduplicatePatients(
    (patientsRes.data ?? []) as Patient[],
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Kiểm tra thuốc mua ngoài
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Chụp ảnh vỉ thuốc, hộp thuốc hoặc đơn giấy bên ngoài để đối chiếu với
          hồ sơ bệnh nhân và đơn thuốc đang uống.
        </p>
      </div>

      <OutsideMedicineChecker
        mode="CLINIC"
        catalogDrugs={drugs.map((d) => ({
          id: d.id,
          code: d.code,
          brand_name: d.brand_name,
          unit: d.unit,
        }))}
        patients={dedupedPatients.map((p) => ({
          id: p.id,
          full_name: p.full_name,
          birth_year: p.birth_year,
          weight_kg: p.weight_kg,
        }))}
        prescriptions={(prescRes.data ?? []) as Pick<
          Prescription,
          "id" | "code" | "patient_id" | "diagnosis_note"
        >[]}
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
