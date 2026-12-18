import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Building2 } from "lucide-react";

import { DashboardSidebarShell } from "@/components/dashboard/sidebar-shell";
import { getOrBootstrapClinic } from "@/lib/bootstrap-clinic";

export const metadata: Metadata = {
  title: "Bảng điều khiển",
};

function ClinicIdentitySkeleton() {
  return (
    <div className="rounded-lg border border-border bg-bg-subtle p-3">
      <div className="h-3 w-20 rounded bg-border" />
      <div className="mt-2 h-4 w-44 rounded bg-border" />
      <div className="mt-1.5 h-3 w-32 rounded bg-border" />
    </div>
  );
}

async function ClinicIdentityCard() {
  const result = await getOrBootstrapClinic();
  if (!result) {
    redirect("/login");
  }

  return (
    <div className="rounded-lg border border-border-accent bg-accent/45 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
        <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Cơ sở đang vận hành</span>
      </div>
      <p className="mt-1 text-xs font-bold leading-5 text-ink">
        {result.clinic.name}
      </p>
      <p className="mt-0.5 truncate font-mono text-[11px] text-ink-muted">
        {result.userEmail}
      </p>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DashboardSidebarShell
      clinicSlot={
        <Suspense fallback={<ClinicIdentitySkeleton />}>
          <ClinicIdentityCard />
        </Suspense>
      }
    >
      {children}
    </DashboardSidebarShell>
  );
}
