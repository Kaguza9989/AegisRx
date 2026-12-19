"use client";

import { useEffect, useState } from "react";
import { Activity, AlertTriangle, Droplets, HeartPulse, Loader2, X } from "lucide-react";

import { formatDateTimeVi } from "@/lib/format-vi";
import {
  VITAL_LEVEL_BADGE_CLASS,
  VITAL_LEVEL_LABEL_VI,
  formatVitalValue,
  vitalKindLabel,
  type HomeVital,
} from "@/lib/home-vitals-shared";

interface PatientVitalsDialogProps {
  patientId: string;
  patientName: string;
  onClose: () => void;
}

export function PatientVitalsDialog({
  patientId,
  patientName,
  onClose,
}: PatientVitalsDialogProps) {
  const [vitals, setVitals] = useState<HomeVital[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/patients/${patientId}/vitals`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          vitals?: HomeVital[];
          error?: string;
        };
        if (cancelled) return;
        if (res.ok) {
          setVitals(data.vitals ?? []);
        } else {
          setError(data.error ?? "Không thể tải chỉ số tại nhà.");
        }
      })
      .catch(() => {
        if (!cancelled) setError("Lỗi kết nối khi tải chỉ số tại nhà.");
      });
    return () => {
      cancelled = true;
    };
  }, [patientId]);

  const latestBp = vitals?.find((v) => v.kind === "BLOOD_PRESSURE");
  const latestSugar = vitals?.find((v) => v.kind === "BLOOD_SUGAR");
  const flaggedCount =
    vitals?.filter((v) => v.level !== "NORMAL").length ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vitals-dialog-title"
    >
      <div className="card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden bg-bg">
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg bg-surface-highlight text-primary">
              <HeartPulse className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h2 id="vitals-dialog-title" className="text-lg font-bold text-ink">
                Chỉ số tại nhà — {patientName}
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Số đo huyết áp, đường huyết do người bệnh hoặc người thân ghi
                từ Sổ thuốc. Xem trước ngày tái khám.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-ink-muted hover:text-ink"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {error ? (
            <p className="rounded-md border border-[#fecaca] bg-critical-bg px-4 py-3 text-sm text-critical-fg">
              {error}
            </p>
          ) : vitals === null ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Đang tải số đo...
            </div>
          ) : vitals.length === 0 ? (
            <p className="rounded-md border border-dashed border-border bg-bg-subtle px-4 py-10 text-center text-sm text-ink-muted">
              Người bệnh chưa ghi số đo nào tại nhà.
            </p>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-white p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                    <Activity className="h-3.5 w-3.5" aria-hidden />
                    Huyết áp gần nhất
                  </p>
                  <p className="stat-num mt-1 text-xl font-bold text-ink">
                    {latestBp ? formatVitalValue(latestBp) : "—"}
                  </p>
                  {latestBp ? (
                    <span className={`badge mt-1 ${VITAL_LEVEL_BADGE_CLASS[latestBp.level]}`}>
                      {VITAL_LEVEL_LABEL_VI[latestBp.level]}
                    </span>
                  ) : null}
                </div>
                <div className="rounded-lg border border-border bg-white p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                    <Droplets className="h-3.5 w-3.5" aria-hidden />
                    Đường huyết gần nhất
                  </p>
                  <p className="stat-num mt-1 text-xl font-bold text-ink">
                    {latestSugar ? formatVitalValue(latestSugar) : "—"}
                  </p>
                  {latestSugar ? (
                    <span className={`badge mt-1 ${VITAL_LEVEL_BADGE_CLASS[latestSugar.level]}`}>
                      {VITAL_LEVEL_LABEL_VI[latestSugar.level]}
                    </span>
                  ) : null}
                </div>
                <div
                  className={`rounded-lg border p-4 ${
                    flaggedCount > 0
                      ? "border-[#fde68a] bg-warning-bg"
                      : "border-[#bbf7d0] bg-safe-bg"
                  }`}
                >
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                    Lần đo cần lưu ý
                  </p>
                  <p
                    className={`stat-num mt-1 text-xl font-bold ${
                      flaggedCount > 0 ? "text-warning-fg" : "text-safe-fg"
                    }`}
                  >
                    {flaggedCount}/{vitals.length}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    trong các lần đo gần đây
                  </p>
                </div>
              </div>

              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
                {vitals.map((v) => (
                  <li
                    key={v.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink">
                        <span className="mr-1.5 font-medium text-ink-muted">
                          {vitalKindLabel(v.kind)}
                        </span>
                        <span className="stat-num">{formatVitalValue(v)}</span>
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {formatDateTimeVi(v.measured_at)}
                        {v.note ? ` · ${v.note}` : ""}
                      </p>
                    </div>
                    <span className={`badge ${VITAL_LEVEL_BADGE_CLASS[v.level]}`}>
                      {VITAL_LEVEL_LABEL_VI[v.level]}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
