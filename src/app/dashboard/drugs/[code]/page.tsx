import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { DrugDetailView } from "@/components/drugs/drug-detail-view";
import { loadDrugMonographByCode } from "@/lib/clinical/drug-lookup";
import { getClinicSessionContext } from "@/lib/db-server";

export const metadata: Metadata = {
  title: "Chi tiết thuốc & hoạt chất",
};

function DetailSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-7 w-44 rounded bg-border/60" />
      <div className="card h-[520px] animate-pulse p-6" />
    </div>
  );
}

async function DashboardDrugDetailLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ code: string }>;
}) {
  const [ctx, params] = await Promise.all([
    getClinicSessionContext(),
    paramsPromise,
  ]);
  if (!ctx) {
    redirect("/login");
  }
  const drug = await loadDrugMonographByCode(
    ctx.db,
    decodeURIComponent(params.code),
    ctx.clinic.id,
  );
  if (!drug) {
    notFound();
  }
  return <DrugDetailView drug={drug} mode="CLINIC" />;
}

export default function DashboardDrugDetailPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <DashboardDrugDetailLoader paramsPromise={params} />
    </Suspense>
  );
}
