"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import {
  ArrowRight,
  Boxes,
  Compass,
  ShieldAlert,
  Smartphone,
  X,
} from "lucide-react";

const STORAGE_KEY = "aegisrx_judge_guide_dismissed_v1";
const CHANGE_EVENT = "aegisrx-judge-guide-change";

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const onChange = () => callback();
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function getSnapshot(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getServerSnapshot(): boolean {
  return false;
}

function setGuideDismissed(dismissed: boolean): void {
  try {
    if (dismissed) {
      window.localStorage.setItem(STORAGE_KEY, "1");
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function JudgeQuickGuide() {
  const isDismissed = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  if (isDismissed) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setGuideDismissed(false)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border-accent bg-white px-3 py-1.5 text-xs font-semibold text-primary-accessible transition-colors hover:bg-surface-highlight"
        >
          <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>Hiện lại: Trải nghiệm nhanh 3 bước cho Giám khảo</span>
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Trải nghiệm nhanh 3 bước cho Giám khảo"
      className="rounded-xl border border-border-accent bg-surface-highlight p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-white px-2.5 py-0.5 text-xs font-semibold text-primary-accessible">
            <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>Hướng dẫn dùng thử</span>
          </span>
          <h2 className="text-base font-bold text-ink sm:text-lg">
            Trải nghiệm nhanh 3 bước cho Giám khảo
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setGuideDismissed(true)}
          aria-label="Ẩn hướng dẫn nhanh cho Giám khảo"
          className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4 shrink-0" aria-hidden />
          <span>Ẩn</span>
        </button>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <div className="flex flex-col justify-between rounded-lg border border-border bg-white p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-critical-bg px-2.5 py-0.5 font-mono text-xs font-bold text-critical-fg">
                Bước 1
              </span>
              <ShieldAlert className="h-4 w-4 text-critical-fg" aria-hidden />
            </div>
            <h3 className="mt-2.5 text-sm font-bold text-ink">
              Xem khóa an toàn dị ứng
            </h3>
            <p className="mt-1 text-xs leading-5 text-ink-muted">
              Vào <strong>Kê đơn</strong>, chọn bệnh nhân có tiền sử dị ứng
              (vd: <em>Ông Nguyễn Văn Hòa</em>) và thử kê{" "}
              <strong>Amoxicillin</strong> để xem hệ thống chặn xuất đơn nguy
              hiểm.
            </p>
          </div>
          <Link
            href="/dashboard/prescribe"
            className="mt-3 inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-primary-accessible hover:underline"
          >
            <span>Mở Kê đơn</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-border bg-white p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-warning-bg px-2.5 py-0.5 font-mono text-xs font-bold text-warning-fg">
                Bước 2
              </span>
              <Boxes className="h-4 w-4 text-warning-fg" aria-hidden />
            </div>
            <h3 className="mt-2.5 text-sm font-bold text-ink">
              Kiểm tra trừ lô FEFO &amp; mã QR
            </h3>
            <p className="mt-1 text-xs leading-5 text-ink-muted">
              Đổi sang thuốc hợp lệ và bấm <strong>Xuất đơn</strong> để xem kho
              tự động trừ lô còn hạn gần nhất (bỏ qua lô hết hạn) và lấy{" "}
              <strong>mã QR</strong>.
            </p>
          </div>
          <Link
            href="/dashboard/inventory"
            className="mt-3 inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-primary-accessible hover:underline"
          >
            <span>Xem Kho lô</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-border bg-white p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-safe-bg px-2.5 py-0.5 font-mono text-xs font-bold text-safe-fg">
                Bước 3
              </span>
              <Smartphone className="h-4 w-4 text-safe-fg" aria-hidden />
            </div>
            <h3 className="mt-2.5 text-sm font-bold text-ink">
              Mở Sổ thuốc người bệnh
            </h3>
            <p className="mt-1 text-xs leading-5 text-ink-muted">
              Quét mã QR hoặc mở đường dẫn <strong>Sổ thuốc</strong> vừa xuất để
              thử chế độ <strong>chữ to</strong> và nút{" "}
              <strong>loa đọc tiếng Việt</strong>.
            </p>
          </div>
          <Link
            href="/dashboard/prescribe"
            className="mt-3 inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-primary-accessible hover:underline"
          >
            <span>Tạo đơn để lấy QR</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
