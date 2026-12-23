"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Boxes,
  Building2,
  ClipboardList,
  FilePlus2,
  Gauge,
  LayoutGrid,
  LogOut,
  Menu,
  ScanLine,
  ShieldCheck,
  Users,
  Watch,
  X,
} from "lucide-react";

import { logoutAction } from "@/app/actions/auth";
import { MEDICAL_DISCLAIMER_TEXT } from "@/lib/disclaimer";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "Tổng quan",
    mobileLabel: "Tổng quan",
    icon: LayoutGrid,
    exact: true,
    bottomNav: true,
  },
  {
    href: "/dashboard/prescribe",
    label: "Kê đơn",
    mobileLabel: "Kê đơn",
    icon: FilePlus2,
    exact: false,
    bottomNav: true,
  },
  {
    href: "/dashboard/drugs",
    label: "Tra cứu thuốc",
    mobileLabel: "Tra cứu",
    icon: BookOpen,
    exact: false,
    bottomNav: true,
  },
  {
    href: "/dashboard/inventory",
    label: "Kho thuốc",
    mobileLabel: "Kho thuốc",
    icon: Boxes,
    exact: false,
    bottomNav: false,
  },
  {
    href: "/dashboard/patients",
    label: "Bệnh nhân",
    mobileLabel: "Bệnh nhân",
    icon: Users,
    exact: false,
    bottomNav: true,
  },
  {
    href: "/dashboard/outside-check",
    label: "Kiểm tra thuốc ngoài",
    mobileLabel: "Thuốc ngoài",
    icon: ScanLine,
    exact: false,
    bottomNav: false,
  },
  {
    href: "/dashboard/iot",
    label: "IoT & Sinh hiệu",
    mobileLabel: "IoT Y tế",
    icon: Watch,
    exact: false,
    bottomNav: false,
  },
  {
    href: "/dashboard/observability",
    label: "Chất lượng & Quan sát",
    mobileLabel: "Quan sát",
    icon: Gauge,
    exact: false,
    bottomNav: false,
  },
  {
    href: "/dashboard/settings",
    label: "Lịch sử đối soát",
    mobileLabel: "Đối soát",
    icon: ClipboardList,
    exact: false,
    bottomNav: false,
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

  useEffect(() => {
    if (!mobileOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen]);

  function isActiveRoute(href: string, exact: boolean): boolean {
    if (exact) {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const bottomItems = NAV_ITEMS.filter((item) => item.bottomNav);

  return (
    <div className="flex min-h-screen flex-col text-ink">
      <header className="no-print sticky top-0 z-30 border-b border-border bg-white/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Thương hiệu */}
          <Link
            href="/dashboard"
            className="flex min-h-[40px] shrink-0 items-center gap-2.5 rounded-lg pr-1"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-accessible text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight text-ink">
                AegisRx
              </p>
              <p className="hidden text-xs font-medium text-ink-muted sm:block">
                Kê đơn an toàn
              </p>
            </div>
          </Link>

          {/* Điều hướng chính trên màn hình rộng (>= 1280px) */}
          <nav
            aria-label="Điều hướng chính"
            className="hidden items-center gap-1 xl:flex"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActiveRoute(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[13px] transition-colors ${
                    active
                      ? "border-primary-accessible bg-primary-accessible font-semibold text-white shadow-sm"
                      : "border-transparent font-medium text-ink-muted hover:border-border hover:bg-surface-highlight hover:text-primary-accessible"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="whitespace-nowrap">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Cụm bên phải: Menu tài khoản phòng khám + nút mở drawer dưới xl */}
          <div className="flex shrink-0 items-center gap-2">
            {clinicSlot}

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-white px-2.5 py-2 text-sm font-semibold text-ink transition-colors hover:border-primary-accessible/50 hover:bg-surface-highlight xl:hidden"
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
            >
              {mobileOpen ? (
                <X className="h-4 w-4" aria-hidden />
              ) : (
                <Menu className="h-4 w-4" aria-hidden />
              )}
              <span className="hidden sm:inline">Menu</span>
            </button>
          </div>
        </div>

        {/* Ngăn kéo menu cho điện thoại & máy tính bảng (< 1280px) */}
        {mobileOpen ? (
          <div
            id="mobile-nav-drawer"
            className="border-t border-border bg-white px-4 py-4 shadow-lg xl:hidden"
          >
            <nav
              aria-label="Menu điều hướng di động"
              className="mx-auto grid max-w-[1440px] gap-1.5 sm:grid-cols-2"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isActiveRoute(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[44px] items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                      active
                        ? "border-primary-accessible bg-primary-accessible font-semibold text-white"
                        : "border-border bg-bg-subtle font-medium text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary-accessible"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span>{item.label}</span>
                  </Link>
                );
              })}

              <Link
                href="/clinic-profile"
                onClick={() => setMobileOpen(false)}
                aria-current={
                  isActiveRoute("/clinic-profile", false) ? "page" : undefined
                }
                className={`flex min-h-[44px] items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                  isActiveRoute("/clinic-profile", false)
                    ? "border-primary-accessible bg-primary-accessible font-semibold text-white"
                    : "border-border bg-bg-subtle font-medium text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary-accessible"
                }`}
              >
                <Building2 className="h-4 w-4 shrink-0" aria-hidden />
                <span>Hồ sơ pháp lý &amp; Bác sĩ</span>
              </Link>

              <form action={logoutAction} className="sm:col-span-2">
                <button
                  type="submit"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-critical-fg/25 bg-critical-bg px-4 py-2.5 text-sm font-semibold text-critical-fg transition-colors hover:bg-red-100"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden />
                  <span>Đăng xuất</span>
                </button>
              </form>
            </nav>
          </div>
        ) : null}
      </header>

      <main className="flex-1 px-4 pb-24 pt-5 sm:px-6 md:pb-8 lg:px-8 lg:pt-6 print:p-0">
        <div className="mx-auto max-w-[1440px]">{children}</div>
        <footer className="no-print mx-auto mt-8 max-w-[1440px] border-t border-border pt-4 text-center text-xs leading-5 text-ink-muted">
          {MEDICAL_DISCLAIMER_TEXT}
        </footer>
      </main>

      {/* Thanh điều hướng dưới cùng cho điện thoại (< 768px) */}
      <nav
        aria-label="Thanh điều hướng nhanh trên điện thoại"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-5">
          {bottomItems.map((item) => {
            const Icon = item.icon;
            const active = isActiveRoute(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] transition-colors ${
                  active
                    ? "font-semibold text-primary-accessible"
                    : "font-medium text-ink-muted hover:text-ink"
                }`}
              >
                {active ? (
                  <span
                    className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-primary-accessible"
                    aria-hidden
                  />
                ) : null}
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                <span className="truncate">{item.mobileLabel}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen ? "Đóng thêm tính năng" : "Mở thêm tính năng"}
            className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] transition-colors ${
              mobileOpen ||
              isActiveRoute("/dashboard/outside-check", false) ||
              isActiveRoute("/dashboard/iot", false) ||
              isActiveRoute("/dashboard/observability", false) ||
              isActiveRoute("/dashboard/settings", false) ||
              isActiveRoute("/clinic-profile", false)
                ? "font-semibold text-primary-accessible"
                : "font-medium text-ink-muted hover:text-ink"
            }`}
          >
            {mobileOpen ? (
              <X className="h-5 w-5 shrink-0" aria-hidden />
            ) : (
              <Menu className="h-5 w-5 shrink-0" aria-hidden />
            )}
            <span>Khác</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
