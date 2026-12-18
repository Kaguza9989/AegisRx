import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  AlertOctagon,
  Clock,
  CreditCard,
  FileText,
  Pill,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { DigitalPillboxActions } from "@/components/public/digital-pillbox-actions";
import type { SafetyReport, ScheduleSlot } from "@/lib/clinical/safety-engine";
import { getVietnamTodayInfo } from "@/lib/db-server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type Clinic,
  type Drug,
  type Patient,
  type Prescription,
  type PrescriptionItem,
} from "@/lib/types";

export const metadata: Metadata = {
  title: "Sổ Thuốc Số — AegisRx",
  description:
    "Đơn thuốc điện tử, lịch uống tách giờ và mã thanh toán VietQR từ AegisRx.",
};

interface AllocatedBatchEntry {
  batch_id?: string;
  batch_number?: string;
  expiry_date?: string;
  quantity_taken?: number;
  quantity?: number;
}

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")} ₫`;
}

function formatDateTimeVi(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function maskPhone(phone: string | null): string {
  if (!phone) return "—";
  const digits = phone.replace(/\s+/g, "");
  if (digits.length < 7) return digits;
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

function PillboxSkeleton() {
  return (
    <div className="min-h-screen bg-bg-subtle py-8 px-4">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="h-10 w-64 rounded-lg bg-border/60" />
        <div className="card h-[560px] bg-bg p-6" />
      </div>
    </div>
  );
}

async function DigitalPillboxContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ shareToken: string }>;
}) {
  const { shareToken } = await paramsPromise;
  if (!shareToken || shareToken.length < 8) {
    notFound();
  }

  const admin = createAdminClient();
  const { data: prescription, error } = await admin
    .from("prescriptions")
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .eq("share_token", shareToken)
    .maybeSingle<Prescription>();

  if (error || !prescription) {
    notFound();
  }

  const [clinicRes, patientRes, itemsRes] = await Promise.all([
    admin
      .from("clinics")
      .select(
        "id, owner_id, name, address, phone, bank_bin, bank_account, bank_account_name, created_at, updated_at",
      )
      .eq("id", prescription.clinic_id)
      .maybeSingle<Clinic>(),
    admin
      .from("patients")
      .select(
        "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
      )
      .eq("id", prescription.patient_id)
      .maybeSingle<Patient>(),
    admin
      .from("prescription_items")
      .select(
        "id, prescription_id, drug_id, quantity, dose_units_per_take, doses_per_day, days_supply, unit_price, allocated_batches",
      )
      .eq("prescription_id", prescription.id),
  ]);

  const clinic = clinicRes.data;
  const patient = patientRes.data;
  const items = (itemsRes.data ?? []) as PrescriptionItem[];
  const drugIds = Array.from(new Set(items.map((i) => i.drug_id)));

  let drugMap = new Map<string, Drug>();
  if (drugIds.length > 0) {
    const drugsRes = await admin
      .from("drugs")
      .select(
        "id, clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global, created_at",
      )
      .in("id", drugIds);
    drugMap = new Map(
      ((drugsRes.data ?? []) as Drug[]).map((d) => [d.id, d]),
    );
  }

  const { currentYear } = getVietnamTodayInfo();
  const schedulePlan = Array.isArray(prescription.schedule_plan)
    ? (prescription.schedule_plan as unknown as ScheduleSlot[])
    : [];
  const safetyReport =
    prescription.safety_report && typeof prescription.safety_report === "object"
      ? (prescription.safety_report as unknown as SafetyReport)
      : null;

  const bankBin = clinic?.bank_bin || "970422";
  const bankAccount = clinic?.bank_account || "0123456789";
  const bankAccountName = clinic?.bank_account_name || "PHONG KHAM AEGISRX";
  const vietQrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankBin)}-${encodeURIComponent(bankAccount)}-compact2.png?amount=${Math.round(Number(prescription.total_amount))}&addInfo=${encodeURIComponent(`AEGISRX ${prescription.code}`)}&accountName=${encodeURIComponent(bankAccountName)}`;

  return (
    <div className="min-h-screen bg-bg-subtle py-6 px-4 print:bg-white print:p-0">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-bold text-ink"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-accent bg-accent text-primary">
              <ShieldCheck className="h-4 w-4" aria-hidden />
            </span>
            <span>AegisRx · Sổ Thuốc Số</span>
          </Link>
          <DigitalPillboxActions shareToken={shareToken} />
        </div>

        <article className="card overflow-hidden bg-bg print:border-0 print:shadow-none">
          <header className="border-b border-border bg-accent/40 px-6 py-5 print:bg-white">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-primary">
                  Sổ Thuốc Số Chuẩn An Toàn Lâm Sàng
                </p>
                <h1 className="mt-1 text-xl font-bold text-ink">
                  {clinic?.name ?? "Phòng khám & Nhà thuốc AegisRx"}
                </h1>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {clinic?.address ? `${clinic.address} · ` : ""}
                  {clinic?.phone
                    ? `ĐT: ${clinic.phone}`
                    : "Hệ thống kê đơn an toàn AegisRx"}
                </p>
              </div>

              <div className="rounded-lg border border-border-accent bg-bg px-4 py-2.5 text-left sm:text-right">
                <p className="text-[11px] font-semibold uppercase text-ink-muted">
                  Mã đơn thuốc
                </p>
                <p className="font-mono text-base font-bold text-primary">
                  {prescription.code}
                </p>
                <p className="text-[11px] text-ink-muted">
                  Xuất lúc:{" "}
                  {formatDateTimeVi(
                    prescription.dispensed_at ?? prescription.created_at,
                  )}
                </p>
              </div>
            </div>
          </header>

          <div className="space-y-6 p-6">
            <section className="grid gap-4 rounded-xl border border-border bg-bg-subtle p-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase text-ink-muted">
                  Thông tin Bệnh nhân
                </p>
                <p className="mt-1 text-base font-bold text-ink">
                  {patient?.full_name ?? "Bệnh nhân"}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Năm sinh: {patient?.birth_year ?? "—"} (
                  {patient?.birth_year
                    ? `${currentYear - patient.birth_year} tuổi`
                    : "—"}
                  ) · Cân nặng: {patient?.weight_kg ?? "—"} kg · SĐT:{" "}
                  {maskPhone(patient?.phone ?? null)}
                </p>
                {patient?.allergies && patient.allergies.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {patient.allergies.map((a) => (
                      <span key={a} className="badge badge-critical">
                        <AlertOctagon className="h-3 w-3" aria-hidden />
                        Dị ứng: {a}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="sm:border-l sm:border-border sm:pl-4">
                <p className="text-xs font-semibold uppercase text-ink-muted">
                  Chẩn đoán &amp; Trạng thái kiểm duyệt
                </p>
                <p className="mt-1 text-sm font-medium text-ink">
                  {prescription.diagnosis_note ||
                    "Theo chỉ định của bác sĩ điều trị"}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span
                    className={`badge ${
                      prescription.safety_status === "CRITICAL_OVERRIDE"
                        ? "badge-critical"
                        : prescription.safety_status === "WARNING"
                          ? "badge-warning"
                          : "badge-safe"
                    }`}
                  >
                    {prescription.safety_status === "CRITICAL_OVERRIDE"
                      ? "Bác sĩ xác nhận vượt cảnh báo"
                      : prescription.safety_status === "WARNING"
                        ? "Có lưu ý tách giờ uống"
                        : "Đạt chuẩn an toàn dược lý"}
                  </span>
                  <span className="badge bg-bg border border-border text-ink-muted">
                    Xuất kho FEFO
                  </span>
                </div>
              </div>
            </section>

            <section>
              <div className="mb-3 flex items-center gap-2">
                <Pill className="h-4 w-4 text-primary" aria-hidden />
                <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                  Chi tiết Thuốc &amp; Truy xuất Lô FEFO
                </h2>
              </div>

              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-bg-subtle text-xs uppercase text-ink-muted">
                    <tr>
                      <th className="px-3.5 py-2.5">#</th>
                      <th className="px-3.5 py-2.5">
                        Tên thuốc &amp; Lô xuất kho
                      </th>
                      <th className="px-3.5 py-2.5">Cách dùng</th>
                      <th className="px-3.5 py-2.5 text-right">Số lượng</th>
                      <th className="px-3.5 py-2.5 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {items.map((item, idx) => {
                      const drug = drugMap.get(item.drug_id);
                      const batches = Array.isArray(item.allocated_batches)
                        ? (item.allocated_batches as unknown as AllocatedBatchEntry[])
                        : [];
                      const lineTotal =
                        Number(item.quantity) * Number(item.unit_price);

                      return (
                        <tr key={item.id}>
                          <td className="px-3.5 py-3 font-mono text-xs text-ink-muted">
                            {idx + 1}
                          </td>
                          <td className="px-3.5 py-3">
                            <p className="font-bold text-ink">
                              {drug?.brand_name ?? "Biệt dược"}
                            </p>
                            {batches.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1.5">
                                {batches.map((b, bIdx) => (
                                  <span
                                    key={b.batch_id ?? `${item.id}-${bIdx}`}
                                    className="rounded border border-border bg-bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-muted"
                                  >
                                    Lô {b.batch_number ?? "—"} · HSD{" "}
                                    {b.expiry_date ?? "—"} (SL:{" "}
                                    {b.quantity_taken ??
                                      b.quantity ??
                                      item.quantity}
                                    )
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3.5 py-3 text-xs text-ink">
                            Uống{" "}
                            <strong>
                              {item.dose_units_per_take}{" "}
                              {drug?.unit ?? "viên"}
                            </strong>
                            /lần × <strong>{item.doses_per_day}</strong>{" "}
                            lần/ngày × <strong>{item.days_supply}</strong> ngày
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono text-xs font-semibold text-ink">
                            {item.quantity} {drug?.unit ?? "viên"}
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono text-xs font-semibold text-ink">
                            {formatVnd(lineTotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t border-border bg-bg-subtle">
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3.5 py-3 text-right text-sm font-bold text-ink"
                      >
                        Tổng cộng thanh toán
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono text-base font-bold text-primary">
                        {formatVnd(Number(prescription.total_amount))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {schedulePlan.length > 0 ? (
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" aria-hidden />
                  <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                    Lịch Uống Thuốc Tách Giờ Trong Ngày
                  </h2>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {schedulePlan.map((slot) => (
                    <div
                      key={slot.slot_id}
                      className="rounded-xl border border-border-accent bg-accent/25 p-3.5 print:border-border print:bg-white"
                    >
                      <div className="flex items-center justify-between border-b border-border-accent/60 pb-2">
                        <span className="font-mono text-base font-bold text-primary">
                          {slot.time}
                        </span>
                        <span className="text-xs font-semibold text-ink-muted">
                          {slot.label}
                        </span>
                      </div>
                      <ul className="mt-2.5 space-y-2 text-xs">
                        {slot.drugs.map((d) => (
                          <li key={`${slot.slot_id}-${d.drug_id}`}>
                            <div className="flex items-center justify-between font-semibold text-ink">
                              <span>{d.brand_name}</span>
                              <span className="font-mono text-primary">
                                {d.dose_units_per_take} {d.unit}
                              </span>
                            </div>
                            <p className="text-[11px] text-ink-muted">
                              {d.meal_instruction}
                            </p>
                            {d.separation_note ? (
                              <p className="mt-0.5 font-medium text-warning-fg">
                                ↳ {d.separation_note}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="grid gap-5 md:grid-cols-12">
              <div className="space-y-3 md:col-span-7">
                <div className="rounded-xl border border-border bg-bg-subtle p-4">
                  <div className="flex items-center gap-2 text-primary">
                    <Sparkles className="h-4 w-4" aria-hidden />
                    <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                      Lời dặn dò của Dược sĩ
                    </h2>
                  </div>
                  <div className="mt-2 whitespace-pre-line text-xs leading-relaxed text-ink">
                    {prescription.counseling_note ||
                      "Vui lòng uống thuốc đúng liều, đúng khung giờ theo lịch đã chia. Liên hệ ngay với phòng khám nếu xuất hiện dấu hiệu bất thường."}
                  </div>
                </div>

                {safetyReport &&
                safetyReport.alerts &&
                safetyReport.alerts.length > 0 ? (
                  <div className="rounded-xl border border-warning-fg/30 bg-warning-bg/35 p-4">
                    <div className="flex items-center gap-1.5 text-warning-fg">
                      <FileText className="h-4 w-4" aria-hidden />
                      <h3 className="text-xs font-bold uppercase">
                        Lưu ý an toàn đã được bác sĩ kiểm duyệt
                      </h3>
                    </div>
                    <ul className="mt-2 space-y-1.5 text-xs text-ink">
                      {safetyReport.alerts.map((a) => (
                        <li key={a.id}>
                          <strong>{a.title}:</strong> {a.clinical_advice}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              <div className="md:col-span-5">
                <div className="flex h-full flex-col items-center justify-between rounded-xl border border-border-accent bg-bg p-4 text-center">
                  <div className="flex items-center gap-1.5 text-primary">
                    <CreditCard className="h-4 w-4" aria-hidden />
                    <h2 className="text-xs font-bold uppercase tracking-wide">
                      Thanh toán nhanh VietQR
                    </h2>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={vietQrUrl}
                    alt={`Mã VietQR thanh toán đơn ${prescription.code}`}
                    className="my-3 h-52 w-52 rounded-lg border border-border object-contain bg-white p-1"
                  />
                  <div className="space-y-0.5 text-xs text-ink-muted">
                    <p className="font-semibold text-ink">{bankAccountName}</p>
                    <p className="font-mono">
                      STK: {bankAccount} (BIN {bankBin})
                    </p>
                    <p className="font-mono font-bold text-primary">
                      {formatVnd(Number(prescription.total_amount))}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </article>
      </div>
    </div>
  );
}

export default function DigitalPillboxPage({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}) {
  return (
    <Suspense fallback={<PillboxSkeleton />}>
      <DigitalPillboxContent paramsPromise={params} />
    </Suspense>
  );
}