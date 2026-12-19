"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Boxes,
  ClipboardList,
  FilePlus2,
  LayoutGrid,
  LogOut,
  Menu,
  ScanLine,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

import { logoutAction } from "@/app/actions/auth";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "Tổng quan",
    icon: LayoutGrid,
    exact: true,
  },
  {
    href: "/dashboard/prescribe",
    label: "Kê đơn",
    icon: FilePlus2,
    exact: false,
  },
  {
    href: "/dashboard/inventory",
    label: "Kho thuốc",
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
    href: "/dashboard/outside-check",
    label: "Kiểm tra thuốc ngoài",
    icon: ScanLine,
    exact: false,
  },
  {
    href: "/dashboard/settings",
    label: "Lịch sử đối soát",
    icon: ClipboardList,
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

  return (
    <div className="flex min-h-screen flex-col text-ink">
      <header className="no-print sticky top-0 z-30 border-b border-border/80 bg-white/75 shadow-[0_1px_0_rgba(255,255,255,0.8),0_8px_24px_rgba(2,132,199,0.07)] backdrop-blur-md supports-[backdrop-filter]:bg-white/65">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Thương hiệu */}
          <Link
            href="/dashboard"
            className="flex shrink-0 items-center gap-2.5"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-primary-bright to-primary-hover text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight text-ink">
                AegisRx
              </p>
              <p className="text-[11px] font-medium text-ink-muted">
                Quản lý đơn thuốc
              </p>
            </div>
          </Link>

          {/* Menu chính trên màn hình rộng */}
          <nav
            aria-label="Điều hướng chính"
            className="hidden items-center gap-0.5 xl:flex"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActiveRoute(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-[13px] transition-colors ${
                    active
                      ? "border-primary bg-primary font-semibold text-white shadow-sm"
                      : "border-transparent font-medium text-ink-muted hover:bg-white/80 hover:text-ink"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="whitespace-nowrap">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Nút tên phòng khám có nhãn xác thực + Đăng xuất */}
          <div className="hidden items-center gap-2 lg:flex">
            {clinicSlot}
            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-white/80 px-2.5 py-2 text-xs font-semibold text-ink-muted transition-colors hover:border-critical-fg/30 hover:bg-critical-bg hover:text-critical-fg"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden />
                <span>Đăng xuất</span>
              </button>
            </form>
          </div>

          {/* Nút mở menu trên màn nhỏ */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-white/80 px-3 py-1.5 text-sm font-medium text-ink hover:bg-white xl:hidden"
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Đóng menu" : "Mở menu"}
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden />
            ) : (
              <Menu className="h-4 w-4" aria-hidden />
            )}
            <span>Menu</span>
          </button>
        </div>

        {/* Menu thả xuống cho màn nhỏ & laptop nhỏ */}
        {mobileOpen ? (
          <div className="border-t border-border bg-white/90 px-4 py-3 backdrop-blur-md xl:hidden">
            <nav className="grid gap-1 sm:grid-cols-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isActiveRoute(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-2.5 rounded-md border px-3 py-2.5 text-sm ${
                      active
                        ? "border-primary bg-primary font-semibold text-white"
                        : "border-transparent font-medium text-ink-muted hover:bg-bg-subtle hover:text-ink"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="mt-3 flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between lg:hidden">
              <div onClick={() => setMobileOpen(false)}>{clinicSlot}</div>
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-critical-fg/30 hover:bg-critical-bg hover:text-critical-fg sm:w-auto"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden />
                  <span>Đăng xuất</span>
                </button>
              </form>
            </div>
          </div>
        ) : null}
      </header>

      <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-7 print:p-0">
        <div className="mx-auto max-w-[1440px]">{children}</div>
      </main>
    </div>
  );
}
