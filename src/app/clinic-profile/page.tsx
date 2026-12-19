import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ClinicProfileClient } from "@/components/clinic-profile/clinic-profile-client";
import { getClinicLegalProfile } from "@/lib/clinic-legal";
import { getClinicSessionContext } from "@/lib/db-server";

function ClinicProfileSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-8 w-72 rounded-md bg-border/60" />
      <div className="card h-96 bg-bg p-6" />
      <div className="card h-64 bg-bg p-6" />
    </div>
  );
}

async function ClinicProfileLoader() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.dbError) {
    return (
      <div className="card border-[#fecaca] bg-critical-bg p-6 text-critical-fg">
        <h1 className="text-lg font-bold">Chưa tải được hồ sơ phòng khám</h1>
        <p className="mt-1 text-sm">{ctx.dbError}</p>
      </div>
    );
  }

  const legalProfile = await getClinicLegalProfile(ctx.db, ctx.clinic.id);
  return (
    <ClinicProfileClient
      initialClinic={ctx.clinic}
      initialLegalProfile={legalProfile}
    />
  );
}

export default function ClinicProfilePage() {
  return (
    <Suspense fallback={<ClinicProfileSkeleton />}>
      <ClinicProfileLoader />
    </Suspense>
  );
}
