import type { Metadata } from "next";

import { ClinicNavButton } from "@/components/dashboard/clinic-nav-button";
import { DashboardSidebarShell } from "@/components/dashboard/sidebar-shell";

export const metadata: Metadata = {
  title: "Tổng quan phòng khám",
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DashboardSidebarShell clinicSlot={<ClinicNavButton />}>
      {children}
    </DashboardSidebarShell>
  );
}
