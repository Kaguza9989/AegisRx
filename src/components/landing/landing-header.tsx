"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Menu, ShieldCheck, X } from "lucide-react";

const LANDING_SECTIONS = [
  { id: "quy-trinh", label: "Quy trình 4 bước" },
  { id: "man-hinh-san-pham", label: "Xem trước sản phẩm" },
  { id: "loi-ich", label: "Lợi ích thực tế" },
  { id: "hoi-dap", label: "Hỏi đáp" },
] as const;

export function LandingHeader() {
  const [activeId, setActiveId] = useState<string>("");
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const elements = LANDING_SECTIONS.map((s) =>
      document.getElementById(s.id),
    ).filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const visibleRatios = new Map<string, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visibleRatios.set(
            entry.target.id,
            entry.isIntersecting ? entry.intersectionRatio : 0,
          );
        }

        let bestId = "";
        let bestRatio = 0;
        for (const sec of LANDING_SECTIONS) {
          const ratio = visibleRatios.get(sec.id) ?? 0;
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestId = sec.id;
          }
        }
        if (bestId) {
          setActiveId(bestId);
        } else if (window.scrollY < 140) {
          setActiveId("");
        }
      },
      {
        rootMargin: "-80px 0px -45% 0px",
        threshold: [0.1, 0.25, 0.5, 0.75],
      },
    );

    for (const el of elements) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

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

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-[40px] shrink-0 items-center gap-2.5 rounded-lg px-1"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-accessible text-white">
            <ShieldCheck className="h-5 w-5" aria-hidden />
          </span>
          <span className="leading-tight">
            <span className="block text-base font-bold tracking-tight text-ink">
              AegisRx
            </span>
            <span className="hidden text-xs font-medium text-ink-muted sm:block">
              Kê đơn an toàn
            </span>
          </span>
        </Link>

        {/* Điều hướng desktop kèm highlight theo section đang cuộn tới */}
        <nav
          aria-label="Điều hướng trang chủ"
          className="hidden items-center gap-1 lg:flex"
        >
          {LANDING_SECTIONS.map((item) => {
            const active = activeId === item.id;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={active ? "location" : undefined}
                className={`inline-flex min-h-[40px] items-center rounded-lg px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-surface-highlight font-semibold text-primary-accessible"
                    : "font-medium text-ink-muted hover:bg-bg-subtle hover:text-ink"
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Nút CTA trên tablet/desktop */}
        <div className="hidden items-center gap-2.5 md:flex">
          <Link href="/login" className="btn-outline px-4 py-2 text-sm">
            Đăng nhập
          </Link>
          <Link href="/register" className="btn-primary px-4 py-2 text-sm">
            <span>Bắt đầu dùng</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        {/* Nút mở menu mobile/tablet */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="landing-mobile-menu"
          aria-label={mobileOpen ? "Đóng menu" : "Mở menu"}
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-white px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-highlight lg:hidden"
        >
          {mobileOpen ? (
            <X className="h-4 w-4" aria-hidden />
          ) : (
            <Menu className="h-4 w-4" aria-hidden />
          )}
          <span className="hidden sm:inline">Menu</span>
        </button>
      </div>

      {/* Menu trượt cho màn hình nhỏ (< 1024px) */}
      {mobileOpen ? (
        <div
          id="landing-mobile-menu"
          className="border-t border-border bg-white px-4 py-4 shadow-lg lg:hidden"
        >
          <nav
            aria-label="Menu mục lục di động"
            className="mx-auto grid max-w-6xl gap-1.5 sm:grid-cols-2"
          >
            {LANDING_SECTIONS.map((item) => {
              const active = activeId === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={() => setMobileOpen(false)}
                  aria-current={active ? "location" : undefined}
                  className={`flex min-h-[44px] items-center rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                    active
                      ? "border-primary-accessible bg-surface-highlight font-semibold text-primary-accessible"
                      : "border-border bg-bg-subtle font-medium text-ink hover:bg-surface-highlight"
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="mx-auto mt-3 flex max-w-6xl flex-col gap-2.5 border-t border-border pt-3 sm:flex-row md:hidden">
            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="btn-outline min-h-[44px] flex-1 text-sm"
            >
              Đăng nhập
            </Link>
            <Link
              href="/register"
              onClick={() => setMobileOpen(false)}
              className="btn-primary min-h-[44px] flex-1 text-sm"
            >
              <span>Bắt đầu dùng</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}
