import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { DrugLookupCatalog } from "@/components/drugs/drug-lookup-catalog";
import { loadEnrichedFormulary } from "@/lib/clinical/drug-lookup";
import { getClinicSessionContext } from "@/lib/db-server";

export const metadata: Metadata = {
  title: "Tra cứu thuốc & hoạt chất",
};

function DrugsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-9 w-72 rounded-lg bg-border/60" />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="card h-56 animate-pulse p-5" />
        ))}
      </div>
    </div>
  );
}

async function DashboardDrugsLoader({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ q?: string }>;
}) {
  const [ctx, sp] = await Promise.all([
    getClinicSessionContext(),
    searchParamsPromise,
  ]);
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.dbError) {
    return (
      <div className="card border-[#fecaca] bg-critical-bg/40 p-6 text-critical-fg">
        <h1 className="text-lg font-bold">Không thể mở Tra cứu thuốc</h1>
        <p className="mt-1 text-sm">{ctx.dbError}</p>
      </div>
    );
  }

  const formulary = await loadEnrichedFormulary(ctx.db, ctx.clinic.id);
  return (
    <DrugLookupCatalog
      drugs={formulary.items}
      mode="CLINIC"
      initialQuery={sp.q ?? ""}
    />
  );
}

export default function DashboardDrugsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <Suspense fallback={<DrugsSkeleton />}>
      <DashboardDrugsLoader searchParamsPromise={searchParams} />
    </Suspense>
  );
}
