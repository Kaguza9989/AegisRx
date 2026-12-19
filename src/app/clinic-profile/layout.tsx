import type { Metadata } from "next";

import { ClinicNavButton } from "@/components/dashboard/clinic-nav-button";
import { DashboardSidebarShell } from "@/components/dashboard/sidebar-shell";

export const metadata: Metadata = {
  title: "Hồ sơ pháp lý & Bác sĩ",
};

export default function ClinicProfileLayout({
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
