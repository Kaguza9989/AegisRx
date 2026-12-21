"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";

import type { Prescription } from "@/lib/types";

interface EditableItem {
  id: string;
  drug_id: string;
  brand_name: string;
  unit: string;
  dose_units_per_take: number;
  doses_per_day: number;
  days_supply: number;
}

interface EditPrescriptionModalProps {
  prescriptionId: string;
  prescriptionCode: string;
  onClose: () => void;
  onSaved: (updated: Prescription, message: string) => void;
}

export function EditPrescriptionModal({
  prescriptionId,
  prescriptionCode,
  onClose,
  onSaved,
}: EditPrescriptionModalProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [diagnosisNote, setDiagnosisNote] = useState("");
  const [counselingNote, setCounselingNote] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [items, setItems] = useState<EditableItem[]>([]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch(`/api/prescriptions/${prescriptionId}`);
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(data.error ?? "Không thể tải thông tin đơn thuốc.");
        } else {
          const rx = data.prescription as Prescription;
          setDiagnosisNote(rx.diagnosis_note ?? "");
          setCounselingNote(rx.counseling_note ?? "");
          setOverrideReason(rx.override_reason ?? "");
          setItems(
            (data.items ?? []).map((i: Record<string, unknown>) => ({
              id: String(i.id),
              drug_id: String(i.drug_id),
              brand_name: String(i.brand_name ?? "Thuốc"),
              unit: String(i.unit ?? "viên"),
              dose_units_per_take: Number(i.dose_units_per_take) || 1,
              doses_per_day: Number(i.doses_per_day) || 2,
              days_supply: Number(i.days_supply) || 5,
            })),
          );
        }
      } catch {
        if (active) setError("Lỗi mạng khi tải chi tiết đơn thuốc.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [prescriptionId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/prescriptions/${prescriptionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diagnosis_note: diagnosisNote.trim(),
          counseling_note: counselingNote.trim(),
          override_reason: overrideReason.trim() || undefined,
          items: items.map((i) => ({
            id: i.id,
            drug_id: i.drug_id,
            dose_units_per_take: i.dose_units_per_take,
            doses_per_day: i.doses_per_day,
            days_supply: i.days_supply,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể cập nhật đơn thuốc.");
      } else {
        const version = data.reminder_config?.schedule_version ?? 1;
        onSaved(
          data.prescription as Prescription,
          `Đã cập nhật đơn ${prescriptionCode} và tự động đồng bộ lại lịch nhắc (phiên bản #${version}).`,
        );
      }
    } catch {
      setError("Lỗi kết nối khi lưu đơn thuốc.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Sửa đơn thuốc ${prescriptionCode}`}
    >
      <div className="card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden bg-bg shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-ink">
              Sửa đơn thuốc {prescriptionCode}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Khi đổi số lần uống/ngày hoặc số ngày dùng, lịch nhắc uống thuốc
              trên điện thoại người bệnh sẽ tự động cập nhật theo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-bg-subtle hover:text-ink"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-ink-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary-accessible" aria-hidden />
            Đang tải đơn thuốc...
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-ink-muted">
                Chẩn đoán bệnh
              </label>
              <input
                type="text"
                required
                value={diagnosisNote}
                onChange={(e) => setDiagnosisNote(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-ink-muted">
                Điều chỉnh liều &amp; số lần uống mỗi ngày
              </p>
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-border bg-bg-subtle/60 p-3.5"
                >
                  <p className="text-sm font-bold text-ink">{item.brand_name}</p>
                  <div className="mt-2 grid grid-cols-3 gap-2.5 text-xs">
                    <label>
                      <span className="text-ink-muted">{item.unit}/lần</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="20"
                        value={item.dose_units_per_take}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id
                                ? {
                                    ...row,
                                    dose_units_per_take: Number(e.target.value),
                                  }
                                : row,
                            ),
                          )
                        }
                        className="mt-1 w-full rounded border border-border bg-bg px-2.5 py-1.5 font-mono text-sm text-ink"
                      />
                    </label>
                    <label>
                      <span className="text-ink-muted">Số lần/ngày</span>
                      <input
                        type="number"
                        min="1"
                        max="4"
                        value={item.doses_per_day}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id
                                ? {
                                    ...row,
                                    doses_per_day: Number(e.target.value),
                                  }
                                : row,
                            ),
                          )
                        }
                        className="mt-1 w-full rounded border border-border bg-bg px-2.5 py-1.5 font-mono text-sm text-ink"
                      />
                    </label>
                    <label>
                      <span className="text-ink-muted">Số ngày</span>
                      <input
                        type="number"
                        min="1"
                        max="90"
                        value={item.days_supply}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id
                                ? { ...row, days_supply: Number(e.target.value) }
                                : row,
                            ),
                          )
                        }
                        className="mt-1 w-full rounded border border-border bg-bg px-2.5 py-1.5 font-mono text-sm text-ink"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted">
                Lời dặn người bệnh
              </label>
              <textarea
                rows={3}
                value={counselingNote}
                onChange={(e) => setCounselingNote(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted">
                Lý do chuyên môn (nếu đơn có cảnh báo an toàn)
              </label>
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Nhập tối thiểu 10 ký tự nếu có cảnh báo..."
                className="mt-1 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink"
              />
            </div>

            {error ? (
              <div className="flex items-start gap-2 rounded-md border border-[#fecaca] bg-critical-bg px-3 py-2 text-xs text-critical-fg">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button type="button" onClick={onClose} className="btn-outline text-xs">
                Hủy bỏ
              </button>
              <button type="submit" disabled={saving} className="btn-primary text-xs">
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                    Đang lưu &amp; đổi lịch nhắc...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                    Lưu đơn &amp; đồng bộ lịch nhắc
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
