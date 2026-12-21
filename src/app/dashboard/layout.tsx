import type { Metadata } from "next";
import { Suspense } from "react";

import { ClinicNavButton } from "@/components/dashboard/clinic-nav-button";
import { DashboardSidebarShell } from "@/components/dashboard/sidebar-shell";

export const metadata: Metadata = {
  title: "Tổng quan phòng khám",
};

function DashboardShellFallback() {
  return <div className="min-h-screen bg-bg-subtle" aria-hidden />;
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<DashboardShellFallback />}>
      <DashboardSidebarShell clinicSlot={<ClinicNavButton />}>
        {children}
      </DashboardSidebarShell>
    </Suspense>
  );
}
