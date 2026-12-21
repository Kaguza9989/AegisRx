import Link from "next/link";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  FilePlus2,
  ScanLine,
  ShieldAlert,
} from "lucide-react";

import { TodayDateLabel } from "@/components/dashboard/today-date-label";

interface OverviewBannerProps {
  clinicName: string;
  isVerified: boolean;
  hasUrgentIssue: boolean;
}

/** Khung tiêu đề gọn sạch đầu trang Tổng quan: tên cơ sở, 1 dòng tóm tắt và 2 nút hành động chính. */
export function OverviewBanner({
  clinicName,
  isVerified,
  hasUrgentIssue,
}: OverviewBannerProps) {
  return (
    <section
      aria-label="Thông tin phòng khám"
      className="rounded-2xl border border-primary-hover/30 bg-gradient-to-r from-[#0369A1] to-[#0284C7] px-5 py-5 text-white shadow-[var(--shadow-card)] sm:px-7"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                isVerified
                  ? "border-white/35 bg-white/15 text-white"
                  : "border-[#fde68a] bg-[#FFFBEB] text-[#B45309]"
              }`}
            >
              {isVerified ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              ) : (
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              )}
              {isVerified ? "Đã xác thực Sở Y tế" : "Chờ xác minh giấy phép"}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white">
              <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <TodayDateLabel includeWeekday />
            </span>
          </div>

          <h1 className="text-xl font-bold leading-snug tracking-tight sm:text-2xl">
            {clinicName}
          </h1>

          <p className="flex items-start gap-2 text-sm text-white/95">
            {hasUrgentIssue ? (
              <ShieldAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-[#FDE68A]"
                aria-hidden
              />
            ) : (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[#BBF7D0]"
                aria-hidden
              />
            )}
            <span>
              {hasUrgentIssue
                ? "Có lô thuốc hoặc đơn kê cần kiểm tra ưu tiên trong bảng cảnh báo bên dưới."
                : "Hoạt động kiểm duyệt đơn thuốc và theo dõi hạn dùng đang vận hành ổn định."}
            </span>
          </p>
        </div>

        <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row">
          <Link
            href="/dashboard/prescribe"
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0369A1] shadow-sm transition-colors hover:bg-surface-highlight"
          >
            <FilePlus2 className="h-4 w-4 shrink-0" aria-hidden />
            <span>Kê đơn mới</span>
          </Link>

          <Link
            href="/dashboard/outside-check"
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-white/70 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-white/20"
          >
            <ScanLine className="h-4 w-4 shrink-0" aria-hidden />
            <span>Kiểm tra thuốc ngoài</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

export function OverviewBannerSkeleton() {
  return (
    <div
      className="h-[148px] animate-pulse rounded-2xl border border-border bg-primary-accessible/25"
      aria-hidden
    />
  );
}
