import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ClinicAccountMenu } from "@/components/dashboard/clinic-account-menu";
import { getClinicLegalProfile } from "@/lib/clinic-legal";
import { getClinicSessionContext } from "@/lib/db-server";

function ClinicNavSkeleton() {
  return (
    <div
      className="h-10 w-36 animate-pulse rounded-lg border border-border bg-bg-subtle"
      aria-hidden
    />
  );
}

async function ClinicNavInner() {
  await connection();
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    redirect("/login");
  }

  const legal = await getClinicLegalProfile(ctx.db, ctx.clinic.id);
  const isVerified = legal.verification_status === "VERIFIED";
  const activeDoctorsCount = legal.doctors.filter((d) => d.is_active).length;

  return (
    <ClinicAccountMenu
      clinicName={ctx.clinic.name}
      userEmail={ctx.userEmail}
      isVerified={isVerified}
      doctorsCount={activeDoctorsCount}
    />
  );
}

export function ClinicNavButton() {
  return (
    <Suspense fallback={<ClinicNavSkeleton />}>
      <ClinicNavInner />
    </Suspense>
  );
}
