"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Boxes,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

import { logoutAction } from "@/app/actions/auth";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "Tổng quan",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    href: "/dashboard/prescribe",
    label: "Kê đơn An toàn",
    icon: FilePlus2,
    exact: false,
  },
  {
    href: "/dashboard/inventory",
    label: "Kho Lô–Date FEFO",
    icon: Boxes,
    exact: false,
  },
  {
    href: "/dashboard/patients",
    label: "Bệnh nhân",
    icon: Users,
    exact: false,
  },
  {
    href: "/dashboard/settings",
    label: "Cài đặt & Bảo mật",
    icon: Settings,
    exact: false,
  },
] as const;

interface DashboardSidebarShellProps {
  clinicSlot: ReactNode;
  children: ReactNode;
}

export function DashboardSidebarShell({
  clinicSlot,
  children,
}: DashboardSidebarShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  function isActiveRoute(href: string, exact: boolean): boolean {
    if (exact) {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-bg">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <Link
          href="/dashboard"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-accent bg-accent text-primary">
            <ShieldCheck className="h-5 w-5" aria-hidden />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-ink">AegisRx</p>
            <p className="text-[11px] font-medium text-ink-muted">
              Kê đơn &amp; Kho FEFO
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-ink-muted hover:bg-bg-subtle hover:text-ink lg:hidden"
          aria-label="Đóng menu điều hướng"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      {/* Clinic Identity Slot */}
      <div className="border-b border-border p-4">{clinicSlot}</div>

      {/* Navigation Links (exact 5 items) */}
      <nav
        aria-label="Điều hướng chính"
        className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActiveRoute(item.href, item.exact);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "border border-border-accent bg-accent text-primary font-semibold"
                  : "border border-transparent text-ink-muted hover:bg-bg-subtle hover:text-ink"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? "text-primary" : "text-ink-muted"
                }`}
                aria-hidden
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Sign Out Footer */}
      <div className="border-t border-border p-4">
        <form action={logoutAction}>
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-bg-subtle px-3.5 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-critical-fg/30 hover:bg-critical-bg hover:text-critical-fg"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            <span>Đăng xuất</span>
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-bg-subtle text-ink">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-border bg-bg lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop + Panel */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
        >
          <div
            className="fixed inset-0 bg-ink/30 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-border bg-bg shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-72">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-bg px-4 lg:hidden">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
            <span className="text-sm font-bold text-ink">AegisRx</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-1.5 text-sm font-medium text-ink hover:bg-bg-subtle"
            aria-label="Mở menu điều hướng"
          >
            <Menu className="h-4 w-4" aria-hidden />
            <span>Menu</span>
          </button>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
