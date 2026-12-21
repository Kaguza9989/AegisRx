"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Activity,
  AlertCircle,
  Ban,
  Bell,
  ExternalLink,
  KeyRound,
  Loader2,
  Pencil,
  Printer,
  X,
} from "lucide-react";

import { formatDateTimeVi, formatVnd } from "@/lib/format-vi";
import { extractPrescriptionMeta } from "@/lib/prescription-meta";
import type { Prescription } from "@/lib/types";

import { AdherenceDetailModal } from "./adherence-detail-modal";
import { EditPrescriptionModal } from "./edit-prescription-modal";

export interface RecentPrescriptionView extends Prescription {
  patient_name: string;
  adherence_percent?: number | null;
  taken_slots?: number;
  missed_slots?: number;
  reminder_granted?: boolean;
}

interface PrescriptionHistoryTableProps {
  prescriptions: RecentPrescriptionView[];
  issuingPassId: string | null;
  onIssueDoctorPass: (id: string, code: string) => void;
  onCancelled: (
    updated: Prescription,
    restoredSummary: string,
  ) => void;
  onUpdated?: (updated: Prescription, summary: string) => void;
}

export function PrescriptionHistoryTable({
  prescriptions,
  issuingPassId,
  onIssueDoctorPass,
  onCancelled,
  onUpdated,
}: PrescriptionHistoryTableProps) {
  const [cancelTarget, setCancelTarget] =
    useState<RecentPrescriptionView | null>(null);
  const [editTarget, setEditTarget] =
    useState<RecentPrescriptionView | null>(null);
  const [adherenceTarget, setAdherenceTarget] =
    useState<RecentPrescriptionView | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 5) {
      setCancelError("Vui lòng nhập lý do hủy đơn (tối thiểu 5 ký tự).");
      return;
    }

    setCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch(`/api/prescriptions/${cancelTarget.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cancel_reason: cancelReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCancelError(data.error ?? "Không thể hủy đơn thuốc.");
      } else {
        const restoredList = (data.restored_batches ?? []) as Array<{
          batch_number: string;
          restored_quantity: number;
        }>;
        const summary =
          restoredList.length > 0
            ? restoredList
                .map((b) => `Lô ${b.batch_number} (+${b.restored_quantity})`)
                .join(", ")
            : "không có lô cần hoàn";
        onCancelled(
          data.prescription as Prescription,
          `Đã hủy đơn ${cancelTarget.code} và hoàn trả tồn kho (${summary}).`,
        );
        setCancelTarget(null);
        setCancelReason("");
      }
    } catch {
      setCancelError("Lỗi kết nối máy chủ khi hủy đơn.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-border bg-bg-subtle px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-ink">
            Lịch sử đơn thuốc đã kê
          </h2>
          <p className="text-xs text-ink-muted">
            Mở sổ thuốc, in đơn giấy chuẩn A4/A5, cấp mã xem đơn tạm (15 phút)
            hoặc hủy đơn để hoàn trả tồn kho.
          </p>
        </div>
        <span className="font-mono text-xs text-ink-muted">
          {prescriptions.length} đơn gần nhất
        </span>
      </div>

      {prescriptions.length === 0 ? (
        <div className="p-8 text-center text-sm text-ink-muted">
          Chưa có đơn thuốc nào được kê tại phòng khám.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-bg-subtle text-xs font-semibold text-ink-muted">
              <tr>
                <th className="px-4 py-3">Mã đơn</th>
                <th className="px-4 py-3">Bệnh nhân &amp; Bác sĩ</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Tuân thủ &amp; Nhắc giờ</th>
                <th className="px-4 py-3">Tổng tiền</th>
                <th className="px-4 py-3">Thời điểm</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {prescriptions.map((rx) => {
                const meta = extractPrescriptionMeta(rx.safety_report);
                const isCancelled = rx.status === "CANCELLED";

                return (
                  <tr
                    key={rx.id}
                    className={
                      isCancelled ? "bg-bg-subtle/70 opacity-80" : "hover:bg-bg-subtle/60"
                    }
                  >
                    <td className="px-4 py-3 font-mono text-xs font-bold text-primary">
                      {rx.code}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{rx.patient_name}</p>
                      <p className="text-xs text-ink-muted">
                        Bác sĩ: {meta.doctor_name} ({meta.doctor_license_number})
                      </p>
                      {rx.diagnosis_note ? (
                        <p className="max-w-xs truncate text-xs text-ink-muted">
                          Chẩn đoán: {rx.diagnosis_note}
                        </p>
                      ) : null}
                      {isCancelled && meta.cancel_reason ? (
                        <p className="mt-1 text-xs font-medium text-critical-fg">
                          Lý do hủy: {meta.cancel_reason}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        {isCancelled ? (
                          <span className="badge badge-critical">Đã hủy</span>
                        ) : (
                          <span
                            className={`badge ${
                              rx.safety_status === "CRITICAL_OVERRIDE"
                                ? "badge-critical"
                                : rx.safety_status === "WARNING"
                                  ? "badge-warning"
                                  : "badge-safe"
                            }`}
                          >
                            {rx.safety_status === "CRITICAL_OVERRIDE"
                              ? "Nguy hiểm (đã xác nhận)"
                              : rx.safety_status === "WARNING"
                                ? "Cần lưu ý"
                                : "An toàn"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {isCancelled ? (
                        <span className="text-xs font-medium text-ink-muted">
                          Đã tắt nhắc giờ
                        </span>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`badge ${
                                rx.adherence_percent === null ||
                                rx.adherence_percent === undefined
                                  ? "badge-mild"
                                  : rx.adherence_percent >= 85
                                    ? "badge-safe"
                                    : rx.adherence_percent >= 60
                                      ? "badge-warning"
                                      : "badge-critical"
                              }`}
                            >
                              {rx.adherence_percent === null ||
                              rx.adherence_percent === undefined
                                ? "Chưa có cữ"
                                : `${rx.adherence_percent}%`}
                            </span>
                            {rx.reminder_granted || meta.reminder_config?.is_granted ? (
                              <span
                                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-safe-fg"
                                title="Người bệnh đã bật thông báo đẩy Web Push"
                              >
                                <Bell className="h-3 w-3" aria-hidden />
                                Bật nhắc
                              </span>
                            ) : null}
                          </div>
                          {(rx.taken_slots ?? 0) > 0 || (rx.missed_slots ?? 0) > 0 ? (
                            <p className="text-[11px] text-ink-muted">
                              Uống {rx.taken_slots ?? 0} · Bỏ lỡ {rx.missed_slots ?? 0}
                            </p>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setAdherenceTarget(rx)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-accessible hover:underline"
                          >
                            <Activity className="h-3 w-3" aria-hidden />
                            Xem chi tiết
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">
                      {formatVnd(rx.total_amount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-muted">
                      {formatDateTimeVi(rx.dispensed_at ?? rx.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {rx.share_token ? (
                          <>
                            <Link
                              href={`/p/${rx.share_token}`}
                              target="_blank"
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary"
                            >
                              Sổ thuốc
                              <ExternalLink className="h-3 w-3" aria-hidden />
                            </Link>
                            <Link
                              href={`/p/${rx.share_token}?print=1`}
                              target="_blank"
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-bg-subtle"
                            >
                              <Printer className="h-3 w-3" aria-hidden />
                              In đơn
                            </Link>
                          </>
                        ) : null}

                        {!isCancelled ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditTarget(rx)}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary"
                            >
                              <Pencil className="h-3 w-3" aria-hidden />
                              Sửa đơn
                            </button>

                            <button
                              type="button"
                              disabled={issuingPassId === rx.id}
                              onClick={() => onIssueDoctorPass(rx.id, rx.code)}
                              className="inline-flex items-center gap-1 rounded-md border border-border-accent bg-surface-highlight px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-accent"
                            >
                              {issuingPassId === rx.id ? (
                                <Loader2
                                  className="h-3 w-3 animate-spin"
                                  aria-hidden
                                />
                              ) : (
                                <KeyRound className="h-3 w-3" aria-hidden />
                              )}
                              Mã 15 phút
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget(rx);
                                setCancelReason("");
                                setCancelError(null);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-[#fecaca] bg-critical-bg px-2.5 py-1.5 text-xs font-semibold text-critical-fg hover:bg-[#fee2e2]"
                            >
                              <Ban className="h-3 w-3" aria-hidden />
                              Hủy đơn
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Hộp thoại Hủy đơn & Hoàn trả tồn kho */}
      {cancelTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="card w-full max-w-md bg-bg p-6">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">
                  Hủy đơn thuốc {cancelTarget.code}
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Đơn sẽ được giữ lại với trạng thái &ldquo;Đã hủy&rdquo; và số
                  lượng thuốc sẽ tự động hoàn trả vào đúng lô kho ban đầu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="rounded p-1 text-ink-muted hover:text-ink"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="cancel-reason-input"
                  className="mb-1 block text-xs font-semibold text-ink"
                >
                  Lý do hủy đơn <span className="text-critical-fg">*</span>
                </label>
                <textarea
                  id="cancel-reason-input"
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="VD: Kê nhầm liều, bệnh nhân đổi ý chưa lấy thuốc..."
                  className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
                />
              </div>

              {cancelError ? (
                <div className="flex items-start gap-2 rounded-md border border-[#fecaca] bg-critical-bg px-3 py-2 text-xs text-critical-fg">
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden
                  />
                  <span>{cancelError}</span>
                </div>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="rounded-md border border-border bg-bg px-4 py-2 text-xs font-semibold text-ink hover:bg-bg-subtle"
                >
                  Quay lại
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleConfirmCancel}
                  className="inline-flex items-center gap-1.5 rounded-md bg-critical-fg px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-60"
                >
                  {cancelling ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      Đang hủy &amp; hoàn kho...
                    </>
                  ) : (
                    "Xác nhận hủy đơn & hoàn kho"
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      {adherenceTarget ? (
        <AdherenceDetailModal
          prescriptionId={adherenceTarget.id}
          prescriptionCode={adherenceTarget.code}
          patientName={adherenceTarget.patient_name}
          onClose={() => setAdherenceTarget(null)}
        />
      ) : null}

      {editTarget ? (
        <EditPrescriptionModal
          prescriptionId={editTarget.id}
          prescriptionCode={editTarget.code}
          onClose={() => setEditTarget(null)}
          onSaved={(updated, message) => {
            onUpdated?.(updated, message);
            setEditTarget(null);
          }}
        />
      ) : null}
    </div>
  );
}
