"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  ShieldAlert,
} from "lucide-react";

export type AlertSeverity = "CRITICAL" | "BLOCKED" | "WARNING";

export interface PriorityAlertItem {
  id: string;
  severity: AlertSeverity;
  primaryTitle: string;
  monoCode: string;
  monoPrefix: string;
  detailText: string;
  actionHref: string;
  actionLabel: string;
  openInNewTab?: boolean;
}

const SEVERITY_ORDER: Record<AlertSeverity, number> = {
  CRITICAL: 0,
  BLOCKED: 1,
  WARNING: 2,
};

const FILTER_OPTIONS: Array<{
  key: "ALL" | AlertSeverity;
  label: string;
}> = [
  { key: "ALL", label: "Tất cả" },
  { key: "CRITICAL", label: "Nguy hiểm" },
  { key: "BLOCKED", label: "Đã chặn" },
  { key: "WARNING", label: "Cần lưu ý" },
];

function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  if (severity === "CRITICAL") {
    return (
      <span className="badge badge-critical shrink-0">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Nguy hiểm</span>
      </span>
    );
  }
  if (severity === "BLOCKED") {
    return (
      <span className="badge badge-critical shrink-0">
        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Đã chặn</span>
      </span>
    );
  }
  return (
    <span className="badge badge-warning shrink-0">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>Cần lưu ý</span>
    </span>
  );
}

export function PriorityAlertsCard({
  items,
  errorMessage,
}: {
  items: PriorityAlertItem[];
  errorMessage?: string;
}) {
  const [filter, setFilter] = useState<"ALL" | AlertSeverity>("ALL");
  const [expanded, setExpanded] = useState(false);

  const sortedItems = useMemo(
    () =>
      [...items].sort(
        (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
      ),
    [items],
  );

  const counts = useMemo(() => {
    let critical = 0;
    let blocked = 0;
    let warning = 0;
    for (const item of sortedItems) {
      if (item.severity === "CRITICAL") critical += 1;
      else if (item.severity === "BLOCKED") blocked += 1;
      else warning += 1;
    }
    return {
      ALL: sortedItems.length,
      CRITICAL: critical,
      BLOCKED: blocked,
      WARNING: warning,
    };
  }, [sortedItems]);

  const filteredItems = useMemo(() => {
    if (filter === "ALL") return sortedItems;
    return sortedItems.filter((item) => item.severity === filter);
  }, [filter, sortedItems]);

  const visibleItems = expanded ? filteredItems : filteredItems.slice(0, 5);
  const hasMore = filteredItems.length > 5;

  return (
    <section
      aria-labelledby="priority-alerts-heading"
      className="card flex h-full flex-col overflow-hidden"
    >
      <div className="border-b border-border bg-surface-highlight/70 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-warning-fg"
              aria-hidden
            />
            <h2
              id="priority-alerts-heading"
              className="text-base font-bold text-ink"
            >
              Cảnh báo cần xử lý ngay
            </h2>
          </div>

          <span
            className={`badge ${
              counts.CRITICAL > 0 || counts.BLOCKED > 0
                ? "badge-critical"
                : counts.WARNING > 0
                  ? "badge-warning"
                  : "badge-safe"
            }`}
          >
            {counts.CRITICAL > 0 || counts.BLOCKED > 0 ? (
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
            ) : counts.WARNING > 0 ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
            )}
            <span>
              {sortedItems.length > 0
                ? `${sortedItems.length} mục ưu tiên`
                : "An toàn"}
            </span>
          </span>
        </div>

        {/* Bộ lọc theo mức độ */}
        {!errorMessage && sortedItems.length > 0 ? (
          <div
            role="group"
            aria-label="Lọc cảnh báo theo mức độ"
            className="mt-3 flex flex-wrap gap-1.5"
          >
            {FILTER_OPTIONS.map((opt) => {
              const active = filter === opt.key;
              const count = counts[opt.key];
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setFilter(opt.key);
                    setExpanded(false);
                  }}
                  aria-pressed={active}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? "border-primary-accessible bg-primary-accessible text-white"
                      : "border-border bg-white text-ink-muted hover:border-border-strong hover:text-ink"
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`stat-num rounded-full px-1.5 py-0.5 text-[11px] ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-bg-subtle text-ink-muted"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col">
        {errorMessage ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <AlertCircle
              className="h-7 w-7 text-critical-fg"
              aria-hidden
            />
            <p className="mt-2 text-sm font-semibold text-ink">
              Không tải được danh sách cảnh báo
            </p>
            <p className="mt-1 max-w-md text-xs text-ink-muted">
              {errorMessage}
            </p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
            <CheckCircle2
              className="h-8 w-8 text-safe-fg"
              aria-hidden
            />
            <p className="mt-2.5 text-sm font-semibold text-ink">
              {filter === "ALL"
                ? "Không có cảnh báo gấp"
                : "Không có mục nào ở mức độ đang chọn"}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {filter === "ALL"
                ? "Tất cả lô thuốc còn hạn tốt và chưa ghi nhận đơn cần xử lý."
                : "Bấm “Tất cả” để xem lại các nhóm cảnh báo khác."}
            </p>
            {filter !== "ALL" ? (
              <button
                type="button"
                onClick={() => setFilter("ALL")}
                className="btn-outline mt-3 px-3 py-1.5 text-xs"
              >
                Xem tất cả cảnh báo
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visibleItems.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-surface-highlight/50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={item.severity} />
                    <span className="truncate text-sm font-bold text-ink">
                      {item.primaryTitle}
                    </span>
                  </div>

                  <p className="text-xs leading-5 text-ink-muted">
                    <span>{item.monoPrefix} </span>
                    <span className="rounded border border-border bg-bg-subtle px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                      {item.monoCode}
                    </span>
                    <span> · {item.detailText}</span>
                  </p>
                </div>

                <Link
                  href={item.actionHref}
                  target={item.openInNewTab ? "_blank" : undefined}
                  rel={item.openInNewTab ? "noopener noreferrer" : undefined}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-white px-3 py-2 text-xs font-semibold text-primary-accessible transition-colors hover:border-primary-accessible hover:bg-surface-highlight"
                >
                  <span>{item.actionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {!errorMessage && hasMore ? (
        <div className="border-t border-border bg-bg-subtle px-5 py-3">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-primary-accessible hover:bg-surface-highlight"
          >
            {expanded
              ? "Thu gọn danh sách"
              : `Xem tất cả (${filteredItems.length} mục)`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
