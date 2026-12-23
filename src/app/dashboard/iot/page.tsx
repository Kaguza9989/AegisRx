import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { IotTelemetryHub } from "@/components/iot/iot-telemetry-hub";
import { getClinicSessionContext } from "@/lib/db-server";
import { deduplicatePatients } from "@/lib/patient-dedup";
import type { Patient } from "@/lib/types";

export const metadata: Metadata = {
  title: "Thiết bị đeo & IoT Y tế",
};

function IotSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-9 w-80 animate-pulse rounded-lg bg-border/60" />
      <div className="card h-96 animate-pulse p-5" />
    </div>
  );
}

async function IotPageLoader() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.dbError) {
    return (
      <div className="card border-[#fecaca] bg-critical-bg p-6 text-sm text-critical-fg">
        <p className="font-bold">Chưa kết nối được dữ liệu phòng khám</p>
        <p className="mt-1 text-xs">{ctx.dbError}</p>
      </div>
    );
  }

  const { data: rawPatients } = await ctx.db
    .from("patients")
    .select(
      "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
    )
    .eq("clinic_id", ctx.clinic.id)
    .order("created_at", { ascending: true });

  const patients = deduplicatePatients((rawPatients ?? []) as Patient[]);

  return <IotTelemetryHub patients={patients} />;
}

export default function DashboardIotPage() {
  return (
    <Suspense fallback={<IotSkeleton />}>
      <IotPageLoader />
    </Suspense>
  );
}
