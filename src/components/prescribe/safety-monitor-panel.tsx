"use client";

import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  ShieldAlert,
} from "lucide-react";

import type { SafetyReport, ScheduleSlot } from "@/lib/clinical/safety-engine";
import { formatNumberVi } from "@/lib/format-vi";

interface SafetyMonitorPanelProps {
  evaluating: boolean;
  evalError: string | null;
  safetyReport: SafetyReport | null;
  schedulePlan: ScheduleSlot[];
  isClinicVerified: boolean;
  overrideReason: string;
  responsibilityConfirmed: boolean;
  dispensing: boolean;
  dispenseError: string | null;
  stockSufficient: boolean;
  canDispense: boolean;
  onChangeOverrideReason: (val: string) => void;
  onChangeResponsibility: (checked: boolean) => void;
  onDispense: () => void;
}

export function SafetyMonitorPanel({
  evaluating,
  evalError,
  safetyReport,
  schedulePlan,
  isClinicVerified,
  overrideReason,
  responsibilityConfirmed,
  dispensing,
  dispenseError,
  stockSufficient,
  canDispense,
  onChangeOverrideReason,
  onChangeResponsibility,
  onDispense,
}: SafetyMonitorPanelProps) {
  const needsResponsibility =
    safetyReport !== null && safetyReport.overall_status !== "SAFE";

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-primary" aria-hidden />
          <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
            Kiểm tra an toàn thuốc
          </h2>
        </div>
        {evaluating ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            Đang kiểm tra...
          </span>
        ) : null}
      </div>

      {!isClinicVerified ? (
        <div className="mt-4 rounded-md border border-[#fecaca] bg-critical-bg p-3.5 text-xs text-critical-fg">
          <p className="flex items-center gap-1.5 font-bold">
            <Lock className="h-4 w-4 shrink-0" aria-hidden />
            Đã khóa xuất đơn — Chờ xác minh giấy phép
          </p>
          <p className="mt-1">
            Vui lòng hoàn tất xác minh giấy phép hoạt động tại trang Hồ sơ pháp
            lý trước khi xuất đơn thuốc.
          </p>
          <Link
            href="/clinic-profile"
            className="mt-2 inline-block font-bold underline"
          >
            Mở Hồ sơ pháp lý &amp; Bác sĩ →
          </Link>
        </div>
      ) : null}

      {evalError ? (
        <div className="mt-4 rounded-md border border-[#fecaca] bg-critical-bg p-3 text-sm text-critical-fg">
          {evalError}
        </div>
      ) : null}

      {!safetyReport && !evaluating ? (
        <div className="mt-4 rounded-md border border-border bg-bg-subtle p-5 text-center text-xs text-ink-muted">
          Thêm ít nhất 1 thuốc ở cột trái để hệ thống tự kiểm tra dị ứng, trùng
          thành phần, thuốc kỵ nhau, thai kỳ/gan thận và xếp lịch uống.
        </div>
      ) : null}

      {safetyReport ? (
        <div className="mt-4 space-y-4">
          {/* Trạng thái tổng */}
          <div
            className={`rounded-md border p-3.5 ${
              safetyReport.overall_status === "CRITICAL"
                ? "border-[#fecaca] bg-critical-bg text-critical-fg"
                : safetyReport.overall_status === "WARNING"
                  ? "border-[#fde68a] bg-warning-bg text-warning-fg"
                  : "border-[#bbf7d0] bg-safe-bg text-safe-fg"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {safetyReport.overall_status === "CRITICAL" ? (
                <AlertOctagon
                  className="mt-0.5 h-5 w-5 shrink-0"
                  aria-hidden
                />
              ) : safetyReport.overall_status === "WARNING" ? (
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0"
                  aria-hidden
                />
              ) : (
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0"
                  aria-hidden
                />
              )}
              <div>
                <p className="text-sm font-bold">
                  {safetyReport.overall_status === "CRITICAL"
                    ? "NGUY HIỂM — ĐÃ CHẶN XUẤT ĐƠN"
                    : safetyReport.overall_status === "WARNING"
                      ? "CẦN LƯU Ý — XEM HƯỚNG DẪN TRƯỚC KHI XUẤT"
                      : "AN TOÀN — CÓ THỂ XUẤT ĐƠN"}
                </p>
                <p className="mt-0.5 text-xs opacity-95">
                  {safetyReport.summary_text}
                </p>
              </div>
            </div>
          </div>

          {/* Chi tiết cảnh báo */}
          {safetyReport.alerts.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                Chi tiết cảnh báo ({safetyReport.alerts.length})
              </p>
              {safetyReport.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-md border border-border bg-bg p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-ink">{alert.title}</span>
                    <span
                      className={`badge ${
                        alert.severity === "CRITICAL"
                          ? "badge-critical"
                          : "badge-warning"
                      }`}
                    >
                      {alert.severity === "CRITICAL"
                        ? "Nguy hiểm"
                        : "Cần lưu ý"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-ink-muted">{alert.description}</p>
                  <p className="mt-1.5 rounded bg-bg-subtle px-2 py-1 text-ink">
                    <strong>Khuyến nghị:</strong> {alert.clinical_advice}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {/* Tổng liều cộng dồn */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              Tổng liều cộng dồn theo hoạt chất
            </p>
            <div className="space-y-2">
              {safetyReport.ingredient_doses.map((dose) => {
                const barPct = Math.min(dose.percent_of_max, 100);
                const barColor = dose.is_overdose
                  ? "bg-critical-fg"
                  : dose.percent_of_max >= 80
                    ? "bg-warning-fg"
                    : "bg-primary";
                return (
                  <div
                    key={dose.ingredient_id}
                    className="rounded-md border border-border bg-bg-subtle/60 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {dose.ingredient_name}
                        {dose.is_duplicate ? (
                          <span className="badge badge-warning ml-1.5">
                            Trùng {dose.source_drugs.length} thuốc
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={`stat-num font-mono font-bold ${
                          dose.is_overdose ? "text-critical-fg" : "text-ink"
                        }`}
                      >
                        {formatNumberVi(dose.daily_mg)} /{" "}
                        {formatNumberVi(dose.effective_limit_mg)} mg (
                        {dose.percent_of_max}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-border">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      Từ:{" "}
                      {dose.source_drugs
                        .map(
                          (s) =>
                            `${s.brand_name} (${s.daily_mg_contribution} mg)`,
                        )
                        .join(" + ")}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Lịch uống tách giờ */}
          {schedulePlan.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-primary" aria-hidden />
                <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                  Lịch uống tách giờ gợi ý
                </p>
              </div>
              <div className="space-y-2">
                {schedulePlan.map((slot) => (
                  <div
                    key={slot.slot_id}
                    className="rounded-md border border-border-accent bg-surface-highlight p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-primary">
                        {slot.time}
                      </span>
                      <span className="font-medium text-ink-muted">
                        {slot.label}
                      </span>
                    </div>
                    <ul className="mt-1.5 space-y-1">
                      {slot.drugs.map((d) => (
                        <li
                          key={`${slot.slot_id}-${d.drug_id}`}
                          className="rounded border border-border bg-bg px-2 py-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-ink">
                              {d.brand_name}
                            </span>
                            <span className="font-mono text-primary">
                              {d.dose_units_per_take} {d.unit}
                            </span>
                          </div>
                          {d.separation_note ? (
                            <p className="mt-0.5 text-[11px] font-medium text-warning-fg">
                              ↳ {d.separation_note}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Xác nhận chịu trách nhiệm khi có cảnh báo Đỏ hoặc Vàng */}
          {needsResponsibility ? (
            <div
              className={`rounded-md border p-3.5 space-y-2.5 ${
                safetyReport.overall_status === "CRITICAL"
                  ? "border-[#fecaca] bg-critical-bg/60"
                  : "border-[#fde68a] bg-warning-bg/60"
              }`}
            >
              <label
                htmlFor="responsibility-reason"
                className={`block text-xs font-bold ${
                  safetyReport.overall_status === "CRITICAL"
                    ? "text-critical-fg"
                    : "text-warning-fg"
                }`}
              >
                Lý do chuyên môn (bắt buộc tối thiểu 10 ký tự)
              </label>
              <textarea
                id="responsibility-reason"
                rows={2}
                value={overrideReason}
                onChange={(e) => onChangeOverrideReason(e.target.value)}
                placeholder="Ghi rõ lý do bác sĩ vẫn giữ nguyên đơn thuốc này..."
                className="w-full rounded-md border border-border bg-bg px-3 py-2 text-xs text-ink"
              />
              <p className="text-[11px] text-ink-muted">
                Hiện đã nhập {overrideReason.trim().length}/10 ký tự tối thiểu.
              </p>

              <label className="flex cursor-pointer items-start gap-2 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={responsibilityConfirmed}
                  onChange={(e) => onChangeResponsibility(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span>
                  Tôi xác nhận đã cân nhắc và chịu trách nhiệm chuyên môn về đơn
                  thuốc này
                </span>
              </label>
            </div>
          ) : null}

          {dispenseError ? (
            <div className="rounded-md border border-[#fecaca] bg-critical-bg p-3 text-xs font-semibold text-critical-fg">
              {dispenseError}
            </div>
          ) : null}

          <button
            type="button"
            disabled={!canDispense}
            onClick={onDispense}
            className={`flex w-full items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-bold transition-colors ${
              canDispense
                ? safetyReport.overall_status === "CRITICAL"
                  ? "bg-critical-fg text-white hover:opacity-90"
                  : "bg-primary text-white hover:bg-primary-hover"
                : "cursor-not-allowed bg-border text-ink-muted"
            }`}
          >
            {dispensing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Đang xuất đơn &amp; trừ kho...
              </>
            ) : !isClinicVerified ? (
              "Đã khóa — Chờ xác minh giấy phép"
            ) : !stockSufficient ? (
              "Không đủ thuốc còn hạn để xuất"
            ) : needsResponsibility ? (
              "Xác nhận trách nhiệm & Xuất đơn thuốc"
            ) : (
              "Xuất đơn thuốc & Ưu tiên lô sắp hết hạn"
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
}
