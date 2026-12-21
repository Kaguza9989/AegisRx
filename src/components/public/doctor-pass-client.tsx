"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertOctagon,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  Pill,
  ShieldCheck,
  Unlock,
} from "lucide-react";

import { PatientSpecialBadges } from "@/components/patients/patient-special-badges";
import type { SafetyReport, ScheduleSlot } from "@/lib/clinical/safety-engine";
import { parsePatientProfile } from "@/lib/patient-profile";

interface VerifiedDossier {
  clinic: { name: string; address: string | null; phone: string | null } | null;
  patient: {
    full_name: string;
    birth_year: number | null;
    weight_kg: number | null;
    phone: string | null;
    allergies: string[];
    notes: string | null;
  } | null;
  prescription: {
    id: string;
    code: string;
    diagnosis_note: string | null;
    safety_status: string;
    override_reason: string | null;
    safety_report: SafetyReport | null;
    schedule_plan: ScheduleSlot[] | null;
    counseling_note: string | null;
    dispensed_at: string | null;
    doctor_pass_expires_at: string | null;
  };
  items: Array<{
    id: string;
    brand_name: string;
    drug_code: string;
    unit: string;
    quantity: number;
    dose_units_per_take: number;
    doses_per_day: number;
    days_supply: number;
    allocated_batches: Array<{
      batch_number?: string;
      expiry_date?: string;
      quantity_taken?: number;
      quantity?: number;
    }> | null;
  }>;
}

interface DoctorPassClientProps {
  shareToken: string;
  prescriptionCode: string;
  clinicName: string;
  hasActivePass: boolean;
  expiresAt: string | null;
  initialRemainingMs: number;
  currentYear: number;
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return "00:00";
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function DoctorPassClient({
  shareToken,
  prescriptionCode,
  clinicName,
  hasActivePass,
  expiresAt,
  initialRemainingMs,
  currentYear,
}: DoctorPassClientProps) {
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [destroyed, setDestroyed] = useState(!hasActivePass);
  const [dossier, setDossier] = useState<VerifiedDossier | null>(null);
  const [remainingMs, setRemainingMs] = useState<number>(initialRemainingMs);

  useEffect(() => {
    if (!expiresAt) return;
    const interval = setInterval(() => {
      const left = Math.max(0, new Date(expiresAt).getTime() - Date.now());
      setRemainingMs(left);
      if (left <= 0) {
        setDestroyed(true);
        setDossier(null);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.trim().length !== 4 || loading || destroyed) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/doctor-pass/${shareToken}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Xác thực mã PIN thất bại.");
        if (data.destroyed || res.status === 410) {
          setDestroyed(true);
        }
      } else {
        setDossier(data.dossier as VerifiedDossier);
      }
    } catch {
      setError("Lỗi kết nối máy chủ khi kiểm tra mã xem đơn tạm.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href={`/p/${shareToken}`}
            className="inline-flex items-center gap-2 text-sm font-bold text-ink hover:text-primary"
          >
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
            AegisRx · Mã xem đơn tạm (15 phút)
          </Link>
          <span className="font-mono text-xs font-semibold text-primary">
            {prescriptionCode}
          </span>
        </div>

        {!dossier ? (
          <div className="card mx-auto max-w-md p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-border-accent bg-accent text-primary">
              <Lock className="h-6 w-6" aria-hidden />
            </div>
            <h1 className="mt-3 text-lg font-bold text-ink">
              Hồ sơ Cấp cứu &amp; Tra cứu Bác sĩ
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              Cơ sở phát hành: <strong className="text-ink">{clinicName}</strong>
            </p>

            {destroyed || remainingMs <= 0 ? (
              <div className="mt-5 rounded-lg border border-critical-fg/30 bg-critical-bg p-4 text-xs text-critical-fg">
                <p className="font-bold">Mã xem đơn tạm chưa được cấp hoặc đã hết hạn</p>
                <p className="mt-1">
                  Để bảo vệ thông tin sức khỏe, đơn thuốc chỉ mở bằng mã 4 chữ
                  số có hiệu lực 15 phút (tự hủy nếu nhập sai 5 lần).
                </p>
              </div>
            ) : (
              <>
                <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-accent/60 px-3 py-1 text-xs font-semibold text-primary">
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  Tự hủy sau:{" "}
                  <span className="font-mono font-bold">
                    {formatRemaining(remainingMs)}
                  </span>
                </div>

                <form onSubmit={handleVerify} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="doctor-pin"
                      className="block text-xs font-semibold text-ink-muted"
                    >
                      Nhập mã PIN 4 chữ số do bệnh nhân / cơ sở cung cấp
                    </label>
                    <input
                      id="doctor-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={pin}
                      onChange={(e) =>
                        setPin(e.target.value.replace(/\D/g, "").slice(0, 4))
                      }
                      placeholder="••••"
                      className="mt-2 w-full rounded-lg border border-border bg-bg px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.5em] text-ink"
                    />
                  </div>

                  {error ? (
                    <div className="rounded-lg border border-critical-fg/30 bg-critical-bg p-3 text-xs font-semibold text-critical-fg">
                      {error}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={pin.length !== 4 || loading}
                    className="btn-primary w-full py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        Đang kiểm tra mã...
                      </>
                    ) : (
                      <>
                        <KeyRound className="h-4 w-4" aria-hidden />
                        Mở khóa Hồ sơ Lâm sàng
                      </>
                    )}
                  </button>
                </form>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Unlocked Header */}
            <div className="card border-safe-fg/40 bg-safe-bg/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-safe-fg">
                  <Unlock className="h-5 w-5" aria-hidden />
                  <p className="text-sm font-bold">
                    Đã mở đơn bằng mã xem đơn tạm (15 phút)
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-bg px-3 py-1 font-mono text-xs font-bold text-primary border border-border-accent">
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  Tự hủy sau {formatRemaining(remainingMs)}
                </span>
              </div>
            </div>

            {/* Full Clinical Dossier */}
            <div className="card space-y-5 p-6">
              <div className="grid gap-4 border-b border-border pb-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase text-ink-muted">
                    Bệnh nhân
                  </p>
                  <p className="mt-1 text-lg font-bold text-ink">
                    {dossier.patient?.full_name}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Năm sinh: {dossier.patient?.birth_year ?? "—"} · Cân nặng:{" "}
                    {dossier.patient?.weight_kg ?? "—"} kg · SĐT:{" "}
                    {dossier.patient?.phone || "—"}
                  </p>
                  {(() => {
                    if (!dossier.patient) return null;
                    const parsedNotes = parsePatientProfile(dossier.patient.notes);
                    return (
                      <>
                        <div className="mt-2">
                          <PatientSpecialBadges
                            notes={dossier.patient.notes}
                            birthYear={dossier.patient.birth_year}
                            weightKg={dossier.patient.weight_kg}
                            currentYear={currentYear}
                          />
                        </div>
                        {parsedNotes.cleanNotes ? (
                          <p className="mt-1.5 text-xs text-ink">
                            <strong>Ghi chú:</strong> {parsedNotes.cleanNotes}
                          </p>
                        ) : null}
                      </>
                    );
                  })()}
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase text-ink-muted">
                    Cảnh báo Dị ứng &amp; Chẩn đoán
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {dossier.patient?.allergies &&
                    dossier.patient.allergies.length > 0 ? (
                      dossier.patient.allergies.map((a) => (
                        <span key={a} className="badge badge-critical">
                          <AlertOctagon className="h-3 w-3" aria-hidden />
                          DỊ ỨNG: {a}
                        </span>
                      ))
                    ) : (
                      <span className="badge badge-safe">Không ghi nhận dị ứng</span>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-ink">
                    <strong>Chẩn đoán:</strong>{" "}
                    {dossier.prescription.diagnosis_note || "—"}
                  </p>
                  {dossier.prescription.override_reason ? (
                    <p className="mt-1.5 rounded bg-critical-bg px-2.5 py-1.5 text-xs font-semibold text-critical-fg">
                      Lý do bác sĩ xác nhận: {dossier.prescription.override_reason}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Medications */}
              <div>
                <div className="mb-2 flex items-center gap-1.5">
                  <Pill className="h-4 w-4 text-primary" aria-hidden />
                  <h2 className="text-sm font-bold uppercase text-ink">
                    Thuốc đang dùng &amp; lô đã xuất
                  </h2>
                </div>
                <div className="space-y-2">
                  {dossier.items.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-border bg-bg-subtle p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-ink">
                          {item.brand_name}{" "}
                          <span className="font-mono font-normal text-ink-muted">
                            ({item.drug_code})
                          </span>
                        </span>
                        <span className="font-mono font-semibold text-primary">
                          {item.dose_units_per_take} {item.unit}/lần ×{" "}
                          {item.doses_per_day} lần/ngày × {item.days_supply} ngày
                        </span>
                      </div>
                      {Array.isArray(item.allocated_batches) &&
                      item.allocated_batches.length > 0 ? (
                        <p className="mt-1 font-mono text-[11px] text-ink-muted">
                          Lô xuất:{" "}
                          {item.allocated_batches
                            .map(
                              (b) =>
                                `${b.batch_number ?? "—"} (HSD ${b.expiry_date ?? "—"}, SL ${b.quantity_taken ?? b.quantity ?? 0})`,
                            )
                            .join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>

              {/* Clinical Alerts from Safety Engine */}
              {dossier.prescription.safety_report?.alerts &&
              dossier.prescription.safety_report.alerts.length > 0 ? (
                <div>
                  <h2 className="mb-2 text-sm font-bold uppercase text-ink">
                    Kết quả kiểm tra an toàn thuốc
                  </h2>
                  <div className="space-y-2">
                    {dossier.prescription.safety_report.alerts.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-lg border border-border p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-ink">{a.title}</span>
                          <span
                            className={`badge ${
                              a.severity === "CRITICAL"
                                ? "badge-critical"
                                : a.severity === "WARNING"
                                  ? "badge-warning"
                                  : "badge-mild"
                            }`}
                          >
                            {a.severity === "CRITICAL"
                              ? "Nguy hiểm"
                              : "Cần lưu ý"}
                          </span>
                        </div>
                        <p className="mt-1 text-ink-muted">{a.description}</p>
                        <p className="mt-1 text-ink">
                          <strong>Khuyến nghị:</strong> {a.clinical_advice}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}