"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  LogOut,
  Stethoscope,
} from "lucide-react";

import { logoutAction } from "@/app/actions/auth";

interface ClinicAccountMenuProps {
  clinicName: string;
  userEmail: string;
  isVerified: boolean;
  doctorsCount: number;
}

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-ZÀ-ỹ0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "PK";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ""}${words[words.length - 1][0] ?? ""}`.toUpperCase();
}

export function ClinicAccountMenu({
  clinicName,
  userEmail,
  isVerified,
  doctorsCount,
}: ClinicAccountMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();
  const initials = getInitials(clinicName);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        title={clinicName}
        aria-label={`Tài khoản cơ sở ${clinicName}, trạng thái ${
          isVerified ? "Đã xác thực" : "Chờ xác minh"
        }`}
        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-border-strong bg-white px-2.5 py-1.5 text-left transition-colors hover:border-primary-accessible/50 hover:bg-surface-highlight"
      >
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent text-xs font-bold text-primary-accessible"
          aria-hidden
        >
          {initials}
        </span>

        <span
          className={`hidden items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold sm:inline-flex ${
            isVerified
              ? "bg-safe-bg text-safe-fg"
              : "bg-warning-bg text-warning-fg"
          }`}
        >
          {isVerified ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          )}
          <span>{isVerified ? "Đã xác thực" : "Chờ xác minh"}</span>
        </span>

        <span
          className={`inline-flex items-center sm:hidden ${
            isVerified ? "text-safe-fg" : "text-warning-fg"
          }`}
          aria-hidden
        >
          {isVerified ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <AlertCircle className="h-4 w-4" />
          )}
        </span>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Thông tin cơ sở và tài khoản"
          className="absolute right-0 z-40 mt-2 w-[calc(100vw-2rem)] max-w-[340px] rounded-xl border border-border bg-white p-2 shadow-[var(--shadow-dropdown)]"
        >
          <div className="rounded-lg border border-border bg-bg-subtle p-3">
            <div className="flex items-start gap-2.5">
              <div
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-bold text-primary-accessible"
                aria-hidden
              >
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold leading-snug text-ink">
                  {clinicName}
                </p>
                <p className="mt-0.5 truncate text-xs text-ink-muted">
                  {userEmail}
                </p>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
              <span
                className={`badge ${
                  isVerified ? "badge-safe" : "badge-warning"
                }`}
              >
                {isVerified ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden />
                )}
                {isVerified ? "Đã xác thực giấy phép" : "Chờ xác minh giấy phép"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2.5 py-0.5 text-xs font-medium text-ink-muted">
                <Stethoscope className="h-3.5 w-3.5 text-primary-accessible" aria-hidden />
                {doctorsCount} bác sĩ
              </span>
            </div>
          </div>

          <div className="mt-1.5 space-y-1">
            <Link
              href="/clinic-profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-highlight hover:text-primary-accessible"
            >
              <Building2 className="h-4 w-4 shrink-0 text-primary-accessible" aria-hidden />
              <span>Hồ sơ pháp lý &amp; Bác sĩ</span>
            </Link>

            <Link
              href="/dashboard/settings"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-highlight hover:text-primary-accessible"
            >
              <ClipboardList className="h-4 w-4 shrink-0 text-primary-accessible" aria-hidden />
              <span>Lịch sử đối soát &amp; Cài đặt</span>
            </Link>
          </div>

          <div className="mt-1.5 border-t border-border pt-1.5">
            <form action={logoutAction}>
              <button
                type="submit"
                role="menuitem"
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold text-critical-fg transition-colors hover:bg-critical-bg"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden />
                <span>Đăng xuất</span>
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
