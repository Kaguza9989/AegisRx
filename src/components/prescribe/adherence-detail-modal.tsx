"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  X,
  XCircle,
} from "lucide-react";

import { formatDateTimeVi, formatDateVi } from "@/lib/format-vi";
import type { PrescriptionAdherenceSummary } from "@/lib/types";

interface AdherenceDetailModalProps {
  prescriptionId: string;
  prescriptionCode: string;
  patientName: string;
  onClose: () => void;
}

const PERIOD_LABEL = {
  MORNING: "Buổi sáng",
  NOON: "Buổi trưa",
  EVENING: "Buổi tối",
} as const;

export function AdherenceDetailModal({
  prescriptionId,
  prescriptionCode,
  patientName,
  onClose,
}: AdherenceDetailModalProps) {
  const [loading, setLoading] = useState(true);
  const [sweeping, setSweeping] = useState(false);
  const [sweepNotice, setSweepNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adherence, setAdherence] =
    useState<PrescriptionAdherenceSummary | null>(null);

  const fetchAdherence = useCallback(async () => {
    const res = await fetch(`/api/prescriptions/${prescriptionId}/adherence`);
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Không tải được báo cáo tuân thủ.");
    } else {
      setError(null);
      setAdherence(data.adherence as PrescriptionAdherenceSummary);
    }
  }, [prescriptionId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await fetchAdherence();
      } catch {
        if (active) setError("Lỗi kết nối khi tải báo cáo tuân thủ.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchAdherence]);

  const handleSweepReminders = async () => {
    setSweeping(true);
    setSweepNotice(null);
    try {
      const res = await fetch("/api/cron/reminders", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setSweepNotice(data.error ?? "Chưa quét được lịch nhắc lúc này.");
      } else {
        setSweepNotice(
          `Đã quét ${data.checkedPrescriptions ?? 0} đơn: gửi ${data.sentNotifications ?? 0} thông báo, ghi nhận bỏ lỡ mới ${data.autoMarkedMissed ?? 0} cữ.`,
        );
        await fetchAdherence();
      }
    } catch {
      setSweepNotice("Lỗi kết nối khi quét & gửi nhắc đến hạn.");
    } finally {
      setSweeping(false);
    }
  };

  const pct = adherence?.adherence_percent ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Tỷ lệ tuân thủ đơn ${prescriptionCode}`}
    >
      <div className="card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden bg-bg shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-ink">
              Tuân thủ uống thuốc — {prescriptionCode}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Bệnh nhân: <strong className="text-ink">{patientName}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={sweeping || loading}
              onClick={handleSweepReminders}
              className="btn-outline min-h-[34px] px-2.5 py-1 text-xs"
            >
              {sweeping ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              )}
              Quét &amp; gửi nhắc đến hạn
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-ink-muted hover:bg-bg-subtle hover:text-ink"
              aria-label="Đóng"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {sweepNotice ? (
            <div
              role="status"
              className="rounded-md border border-border-accent bg-surface-highlight px-3.5 py-2.5 text-xs font-semibold text-primary-accessible"
            >
              {sweepNotice}
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-ink-muted">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary-accessible" aria-hidden />
              Đang tải nhật ký uống thuốc...
            </div>
          ) : error ? (
            <div className="flex items-start gap-2 rounded-lg border border-[#fecaca] bg-critical-bg p-4 text-sm text-critical-fg">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{error}</span>
            </div>
          ) : adherence ? (
            <>
              {/* Chỉ số tổng hợp */}
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-border-accent bg-surface-highlight p-3.5">
                  <p className="text-[11px] font-semibold uppercase text-ink-muted">
                    Tỷ lệ tuân thủ
                  </p>
                  <p
                    className={`stat-num mt-1 text-2xl font-bold ${
                      pct === null
                        ? "text-ink-muted"
                        : pct >= 85
                          ? "text-safe-fg"
                          : pct >= 60
                            ? "text-warning-fg"
                            : "text-critical-fg"
                    }`}
                  >
                    {pct === null ? "—" : `${pct}%`}
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-bg p-3.5">
                  <p className="text-[11px] font-semibold uppercase text-ink-muted">
                    Đã uống
                  </p>
                  <p className="stat-num mt-1 text-2xl font-bold text-safe-fg">
                    {adherence.taken_slots}
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-bg p-3.5">
                  <p className="text-[11px] font-semibold uppercase text-ink-muted">
                    Bỏ lỡ
                  </p>
                  <p className="stat-num mt-1 text-2xl font-bold text-critical-fg">
                    {adherence.missed_slots}
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-bg p-3.5">
                  <p className="text-[11px] font-semibold uppercase text-ink-muted">
                    Nhắc giờ Web Push
                  </p>
                  <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-ink">
                    {adherence.schedule_status === "CANCELLED" ? (
                      <>
                        <BellOff className="h-4 w-4 text-critical-fg" aria-hidden />
                        Đã hủy đơn
                      </>
                    ) : adherence.consent_granted ? (
                      <>
                        <Bell className="h-4 w-4 text-safe-fg" aria-hidden />
                        Đang bật
                      </>
                    ) : (
                      <>
                        <BellOff className="h-4 w-4 text-ink-muted" aria-hidden />
                        Chưa bật
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-bg-subtle px-4 py-2.5 text-xs text-ink-muted">
                <span>
                  Múi giờ nhắc:{" "}
                  <strong className="font-mono text-ink">
                    {adherence.timezone}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Phiên bản lịch:{" "}
                  <strong className="font-mono text-ink">
                    #{adherence.schedule_version}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Các buổi:{" "}
                  <strong className="text-ink">
                    {adherence.active_periods.length > 0
                      ? adherence.active_periods
                          .map((p) => PERIOD_LABEL[p])
                          .join(", ")
                      : "Đã tắt"}
                  </strong>
                </span>
              </div>

              {/* Nhật ký từng buổi */}
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-bg-subtle font-semibold text-ink-muted">
                    <tr>
                      <th className="px-3.5 py-2.5">Ngày</th>
                      <th className="px-3.5 py-2.5">Buổi</th>
                      <th className="px-3.5 py-2.5">Trạng thái</th>
                      <th className="px-3.5 py-2.5">Thời điểm / Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {adherence.entries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-8 text-center text-ink-muted"
                        >
                          Chưa có nhật ký cữ uống thuốc cho đơn này.
                        </td>
                      </tr>
                    ) : (
                      adherence.entries.map((entry) => (
                        <tr key={`${entry.date}-${entry.period}`}>
                          <td className="px-3.5 py-2.5 font-mono font-semibold text-ink">
                            {formatDateVi(entry.date)}
                          </td>
                          <td className="px-3.5 py-2.5 text-ink">
                            {PERIOD_LABEL[entry.period]}
                          </td>
                          <td className="px-3.5 py-2.5">
                            {entry.status === "TAKEN" ? (
                              <span className="badge badge-safe">
                                <CheckCircle2 className="h-3 w-3" aria-hidden />
                                Đã uống
                              </span>
                            ) : entry.status === "MISSED" ? (
                              <span className="badge badge-critical">
                                <XCircle className="h-3 w-3" aria-hidden />
                                Bỏ lỡ
                              </span>
                            ) : (
                              <span className="badge badge-mild">
                                <Clock className="h-3 w-3" aria-hidden />
                                Chờ uống
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-ink-muted">
                            {entry.recorded_at
                              ? formatDateTimeVi(entry.recorded_at)
                              : entry.note || "—"}
                            {entry.recorded_at && entry.note
                              ? ` — ${entry.note}`
                              : ""}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
