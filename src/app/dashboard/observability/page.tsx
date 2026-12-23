import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ObservabilityDashboard } from "@/components/observability/observability-dashboard";
import { getClinicSessionContext } from "@/lib/db-server";

export const metadata: Metadata = {
  title: "Quản trị chất lượng & Quan sát hệ thống",
};

function ObsSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-9 w-96 animate-pulse rounded-lg bg-border/60" />
      <div className="card h-96 animate-pulse p-5" />
    </div>
  );
}

async function ObsLoader() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    redirect("/login");
  }
  return <ObservabilityDashboard />;
}

export default function DashboardObservabilityPage() {
  return (
    <Suspense fallback={<ObsSkeleton />}>
      <ObsLoader />
    </Suspense>
  );
}
