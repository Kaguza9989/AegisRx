import Link from "next/link";
import { CalendarDays, CheckCircle2, Clock, FilePlus2, ScanLine, ShieldAlert } from "lucide-react";

interface OverviewBannerProps {
  clinicName: string;
  isVerified: boolean;
  dateLabel: string;
  weekdayLabel: string;
  summaryParts: string[];
  hasUrgentIssue: boolean;
}

/** Khung tiêu đề nổi bật đầu trang Tổng quan: dải xanh dương y tế chuyển sắc. */
export function OverviewBanner({
  clinicName,
  isVerified,
  dateLabel,
  weekdayLabel,
  summaryParts,
  hasUrgentIssue,
}: OverviewBannerProps) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-[#0369A1]/40 bg-gradient-to-br from-[#0369A1] via-[#0284C7] to-[#0EA5E9] text-white shadow-[0_2px_4px_rgba(3,105,161,0.18),0_18px_40px_rgba(2,132,199,0.28)]">
      {/* Họa tiết hình học y tế mờ nhẹ phía sau */}
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full text-white opacity-[0.12]"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMaxYMid slice"
        viewBox="0 0 800 220"
      >
        <defs>
          <pattern id="bannerGrid" width="28" height="28" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.2" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="800" height="220" fill="url(#bannerGrid)" />
        <g fill="none" stroke="currentColor" strokeWidth="1.5">
          <circle cx="690" cy="60" r="120" />
          <circle cx="690" cy="60" r="82" />
          <circle cx="690" cy="60" r="44" />
          <rect x="520" y="130" width="150" height="150" rx="28" transform="rotate(18 595 205)" />
        </g>
        <g fill="currentColor">
          <rect x="672" y="26" width="36" height="68" rx="9" />
          <rect x="656" y="42" width="68" height="36" rx="9" />
          <rect x="84" y="150" width="14" height="40" rx="4" opacity="0.7" />
          <rect x="71" y="163" width="40" height="14" rx="4" opacity="0.7" />
        </g>
      </svg>

      <div className="relative flex flex-col gap-6 px-5 py-6 sm:px-8 sm:py-7 lg:flex-row lg:items-center lg:justify-between">
        {/* Bên trái: tên phòng khám, huy hiệu, ngày, tóm tắt */}
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold backdrop-blur-sm ${
                isVerified
                  ? "border-white/40 bg-white/20 text-white"
                  : "border-[#fde68a] bg-[#FFFBEB] text-[#B45309]"
              }`}
            >
              {isVerified ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <Clock className="h-3.5 w-3.5" aria-hidden />
              )}
              {isVerified ? "Đã xác thực Sở Y tế" : "Chờ xác minh giấy phép"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-medium text-white/95 backdrop-blur-sm">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden />
              {weekdayLabel}, {dateLabel}
            </span>
          </div>

          <h1 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
            {clinicName}
          </h1>

          <p className="flex max-w-2xl items-start gap-2 text-sm leading-6 text-white/90">
            {hasUrgentIssue ? (
              <ShieldAlert
                className="mt-1 h-4 w-4 shrink-0 text-[#FDE68A]"
                aria-hidden
              />
            ) : (
              <CheckCircle2
                className="mt-1 h-4 w-4 shrink-0 text-[#BBF7D0]"
                aria-hidden
              />
            )}
            <span>{summaryParts.join(" · ")}</span>
          </p>
        </div>

        {/* Bên phải: 2 nút nổi bật */}
        <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row lg:flex-col xl:flex-row">
          <Link
            href="/dashboard/prescribe"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-bold text-[#0369A1] shadow-[0_4px_14px_rgba(15,23,42,0.18)] transition hover:-translate-y-0.5 hover:bg-[#F0F9FF] hover:shadow-[0_8px_20px_rgba(15,23,42,0.22)]"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden />
            Kê đơn mới
          </Link>
          <Link
            href="/dashboard/outside-check"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/60 bg-white/15 px-5 py-3 text-sm font-bold text-white backdrop-blur-sm transition hover:-translate-y-0.5 hover:bg-white/25"
          >
            <ScanLine className="h-4 w-4" aria-hidden />
            Kiểm tra thuốc ngoài
          </Link>
        </div>
      </div>
    </section>
  );
}

export function OverviewBannerSkeleton() {
  return (
    <div className="h-[178px] animate-pulse rounded-2xl border border-[#0369A1]/30 bg-gradient-to-br from-[#0369A1] via-[#0284C7] to-[#0EA5E9] opacity-80" />
  );
}
