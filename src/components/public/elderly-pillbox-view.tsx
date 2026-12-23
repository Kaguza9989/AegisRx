"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Moon,
  Printer,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunrise,
  Type,
  Volume2,
  XCircle,
} from "lucide-react";

import { OutsideMedicineChecker } from "@/components/outside-check/outside-medicine-checker";
import { formatDateTimeVi, formatDateVi, formatVnd } from "@/lib/format-vi";
import { MEDICAL_DISCLAIMER_TEXT } from "@/lib/disclaimer";
import type { HomeVital } from "@/lib/home-vitals-shared";
import {
  getCheckinKey,
  type DoseCheckinRecord,
  type DosePeriod,
  type PrescriptionMeta,
} from "@/lib/prescription-meta";
import type { SafetyEngineItem } from "@/lib/clinical/safety-engine";
import type {
  ActiveIngredient,
  Clinic,
  Drug,
  DrugIngredient,
  IngredientInteraction,
  Patient,
  Prescription,
} from "@/lib/types";

import {
  PrintablePrescriptionSheet,
  type PrintableDrugItem,
} from "./printable-prescription-sheet";
import { AdherenceMeter } from "./adherence-meter";
import { HomeVitalsCard } from "./home-vitals-card";
import { MedicationReminderCard } from "./medication-reminder-card";

export interface SessionDrugLine {
  key: string;
  drug_code?: string | null;
  brand_name: string;
  dose_text: string;
  instruction: string;
  separation_note: string | null;
}

export interface DaySessionGroup {
  period: DosePeriod;
  title: string;
  timeHint: string;
  drugs: SessionDrugLine[];
}

interface ElderlyPillboxViewProps {
  shareToken: string;
  clinic: Clinic | null;
  operatingLicenseNumber: string;
  isClinicVerified: boolean;
  patient: Patient | null;
  currentYear: number;
  prescription: Prescription;
  meta: PrescriptionMeta;
  todayStr: string;
  sessions: DaySessionGroup[];
  printableItems: PrintableDrugItem[];
  catalogDrugs: Drug[];
  outsideClinicalContext?: {
    patient: Patient | null;
    existingItems: SafetyEngineItem[];
    ingredients: ActiveIngredient[];
    drugIngredients: DrugIngredient[];
    interactions: IngredientInteraction[];
    currentYear: number;
  };
  vietQrUrl: string;
  bankBin: string;
  bankAccount: string;
  bankAccountName: string;
  pillboxAbsoluteUrl: string;
  initialVitals: HomeVital[];
  currentHour: number;
  autoPrint?: boolean;
}

export function ElderlyPillboxView({
  shareToken,
  clinic,
  operatingLicenseNumber,
  isClinicVerified,
  patient,
  currentYear,
  prescription,
  meta,
  todayStr,
  sessions,
  printableItems,
  catalogDrugs,
  outsideClinicalContext,
  vietQrUrl,
  bankBin,
  bankAccount,
  bankAccountName,
  pillboxAbsoluteUrl,
  initialVitals,
  currentHour,
  autoPrint = false,
}: ElderlyPillboxViewProps) {
  const [largeText, setLargeText] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const [showOutsideChecker, setShowOutsideChecker] = useState(false);
  const [checkins, setCheckins] = useState<Record<string, DoseCheckinRecord>>(
    meta.dose_checkins ?? {},
  );
  const [savingPeriod, setSavingPeriod] = useState<DosePeriod | null>(null);

  useEffect(() => {
    if (autoPrint) {
      const timer = setTimeout(() => {
        window.print();
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [autoPrint]);

  const speakVietnamese = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setVoiceMessage(
        "Thiết bị này chưa hỗ trợ tính năng đọc giọng nói tiếng Việt.",
      );
      return;
    }

    setVoiceMessage(null);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "vi-VN";
    utterance.rate = 0.92;
    const voices = window.speechSynthesis.getVoices();
    const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith("vi"));
    if (viVoice) {
      utterance.voice = viVoice;
    }
    window.speechSynthesis.speak(utterance);
  };

  const fullDaySpeechText = useMemo(() => {
    const parts = sessions
      .filter((s) => s.drugs.length > 0)
      .map((s) => {
        const meds = s.drugs
          .map(
            (d) =>
              `${d.brand_name}, uống ${d.dose_text}, ${d.instruction}${d.separation_note ? `, lưu ý ${d.separation_note}` : ""}`,
          )
          .join(". ");
        return `${s.title}: ${meds}`;
      });
    return `Hướng dẫn uống thuốc hôm nay cho ${patient?.full_name ?? "bác"}. ${parts.join(". ")}`;
  }, [sessions, patient?.full_name]);

  const handleSetDoseStatus = async (period: DosePeriod, taken: boolean) => {
    if (prescription.status === "CANCELLED") return;
    setSavingPeriod(period);
    try {
      const res = await fetch(`/api/pillbox/${shareToken}/checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          period,
          taken,
          status: taken ? "TAKEN" : "MISSED",
          source: "PATIENT_WEB",
        }),
      });
      const data = await res.json();
      if (res.ok && data.dose_checkins) {
        setCheckins(data.dose_checkins as Record<string, DoseCheckinRecord>);
      }
    } finally {
      setSavingPeriod(null);
    }
  };

  const periodIcon = (period: DosePeriod) => {
    if (period === "MORNING") return Sunrise;
    if (period === "NOON") return Sun;
    return Moon;
  };

  const activePeriods = sessions
    .filter((s) => s.drugs.length > 0)
    .map((s) => s.period);
  const courseStartMs = Date.parse(
    prescription.dispensed_at ?? prescription.created_at,
  );
  const courseStartDateStr = Number.isNaN(courseStartMs)
    ? todayStr
    : new Date(courseStartMs + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const courseDays = Math.max(
    1,
    ...printableItems.map((i) => Number(i.days_supply) || 1),
  );

  return (
    <div className="min-h-screen print:bg-white">
      {/* Bản in giấy A4/A5 chuẩn */}
      <PrintablePrescriptionSheet
        clinic={clinic}
        operatingLicenseNumber={operatingLicenseNumber}
        patient={patient}
        currentYear={currentYear}
        prescription={prescription}
        meta={meta}
        items={printableItems}
        pillboxAbsoluteUrl={pillboxAbsoluteUrl}
      />

      {/* Giao diện Sổ thuốc trên màn hình (ẩn khi in) */}
      <div
        className={`no-print mx-auto max-w-4xl px-4 py-6 space-y-5 ${
          largeText ? "text-[17px] leading-relaxed" : "text-sm"
        }`}
      >
        {/* Thanh công cụ trên cùng */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-bold text-ink"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-border-accent bg-surface-highlight text-primary">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </span>
            <span>Sổ thuốc người bệnh</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLargeText((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 font-semibold transition-colors ${
                largeText
                  ? "border-primary bg-primary text-white"
                  : "border-border bg-bg text-ink hover:bg-surface-highlight"
              }`}
            >
              <Type className="h-4 w-4" aria-hidden />
              Chế độ chữ to dễ đọc
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="btn-primary"
            >
              <Printer className="h-4 w-4" aria-hidden />
              In đơn thuốc
            </button>

            <Link
              href={`/doctor-pass/${shareToken}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-border-accent bg-surface-highlight px-3 py-2 font-semibold text-primary hover:bg-accent"
            >
              <KeyRound className="h-4 w-4" aria-hidden />
              Mã xem đơn tạm (15 phút)
            </Link>
          </div>
        </div>

        {/* Khung tin cậy đầu trang */}
        <section className="card overflow-hidden">
          <div className="border-b border-border bg-surface-highlight px-6 py-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1
                    className={`font-bold text-ink ${
                      largeText ? "text-2xl" : "text-xl"
                    }`}
                  >
                    {clinic?.name ?? "Phòng khám AegisRx"}
                  </h1>
                  {isClinicVerified ? (
                    <span className="badge badge-safe">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      Đã xác thực giấy phép
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Giấy phép hoạt động:{" "}
                  <strong className="font-mono text-ink">
                    {operatingLicenseNumber}
                  </strong>
                  {clinic?.phone ? ` · ĐT: ${clinic.phone}` : ""}
                </p>
                <p className="mt-1.5 text-ink">
                  Bác sĩ kê đơn: <strong>{meta.doctor_name}</strong>{" "}
                  <span className="font-mono text-xs text-ink-muted">
                    (Số giấy phép hành nghề: {meta.doctor_license_number})
                  </span>
                </p>
              </div>

              <div className="rounded-md border border-border-accent bg-bg px-4 py-2.5 sm:text-right">
                <p className="text-[11px] font-semibold uppercase text-ink-muted">
                  Mã đơn thuốc
                </p>
                <p className="font-mono text-base font-bold text-primary">
                  {prescription.code}
                </p>
                {meta.valid_until_date ? (
                  <p className="text-[11px] text-ink-muted">
                    Hạn dùng đơn: {formatDateVi(meta.valid_until_date)}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid gap-4 p-6 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase text-ink-muted">
                Người bệnh &amp; Chẩn đoán
              </p>
              <p
                className={`mt-1 font-bold text-ink ${
                  largeText ? "text-xl" : "text-base"
                }`}
              >
                {patient?.full_name ?? "Bệnh nhân"}
              </p>
              <p className="mt-0.5 text-ink-muted">
                {prescription.diagnosis_note || "Theo chỉ định của bác sĩ"}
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

            {meta.follow_up_date ? (
              <div className="flex items-center gap-3 rounded-md border border-border-accent bg-surface-highlight p-4">
                <CalendarClock
                  className="h-8 w-8 shrink-0 text-primary"
                  aria-hidden
                />
                <div>
                  <p className="text-xs font-bold uppercase text-primary">
                    Ngày hẹn tái khám
                  </p>
                  <p
                    className={`font-mono font-bold text-ink ${
                      largeText ? "text-2xl" : "text-xl"
                    }`}
                  >
                    {formatDateVi(meta.follow_up_date)}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Vui lòng quay lại phòng khám đúng hẹn để bác sĩ kiểm tra.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-md border border-border bg-bg-subtle p-4">
                <p className="text-xs font-semibold uppercase text-ink-muted">
                  Trạng thái đơn thuốc
                </p>
                <div className="mt-2">
                  <span
                    className={`badge ${
                      prescription.status === "CANCELLED"
                        ? "badge-critical"
                        : prescription.safety_status === "CRITICAL_OVERRIDE"
                          ? "badge-critical"
                          : prescription.safety_status === "WARNING"
                            ? "badge-warning"
                            : "badge-safe"
                    }`}
                  >
                    {prescription.status === "CANCELLED"
                      ? "Đơn đã hủy"
                      : prescription.safety_status === "CRITICAL_OVERRIDE"
                        ? "Nguy hiểm (bác sĩ đã xác nhận)"
                        : prescription.safety_status === "WARNING"
                          ? "Cần lưu ý tách giờ uống"
                          : "An toàn"}
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Thanh nghe đọc toàn bộ lịch hôm nay */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-accent bg-surface-highlight px-5 py-3.5">
          <div>
            <p className="font-bold text-ink">
              Lịch uống thuốc hôm nay ({formatDateVi(todayStr)})
            </p>
            <p className="text-xs text-ink-muted">
              Bấm &ldquo;Đã uống&rdquo; ở mỗi buổi để người nhà ở xa mở link xem
              được ngay.
            </p>
          </div>
          <button
            type="button"
            onClick={() => speakVietnamese(fullDaySpeechText)}
            className={`inline-flex items-center gap-2 rounded-md border border-primary bg-bg font-bold text-primary hover:bg-accent ${
              largeText ? "px-5 py-3 text-base" : "px-4 py-2 text-sm"
            }`}
          >
            <Volume2 className="h-4 w-4" aria-hidden />
            Nghe đọc toàn bộ lịch hôm nay
          </button>
        </div>

        {voiceMessage ? (
          <p className="rounded-md border border-[#fde68a] bg-warning-bg px-4 py-2.5 text-xs font-medium text-warning-fg">
            {voiceMessage}
          </p>
        ) : null}

        {/* Nhắc uống thuốc tự động (Web Push + hướng dẫn iPhone + múi giờ) */}
        <MedicationReminderCard
          shareToken={shareToken}
          prescriptionStatus={prescription.status}
          activePeriods={activePeriods}
          initialReminderConfig={meta.reminder_config}
          largeText={largeText}
        />

        {/* Thanh mức độ uống thuốc đều đặn trong tuần */}
        <AdherenceMeter
          activePeriods={activePeriods}
          checkins={checkins}
          todayStr={todayStr}
          startDateStr={courseStartDateStr}
          daysSupply={courseDays}
          currentHour={currentHour}
          largeText={largeText}
        />

        {/* 3 khung Sáng - Trưa - Tối */}
        <div className="grid gap-4 md:grid-cols-3">
          {sessions.map((session) => {
            const Icon = periodIcon(session.period);
            const key = getCheckinKey(todayStr, session.period);
            const checkin = checkins[key];
            const isTaken = checkin?.taken === true;
            const isMissed = checkin !== undefined && checkin.taken === false;
            const isCancelled = prescription.status === "CANCELLED";
            const sessionSpeech =
              session.drugs.length > 0
                ? `${session.title}. ${session.drugs
                    .map(
                      (d) =>
                        `${d.brand_name}, ${d.dose_text}, ${d.instruction}`,
                    )
                    .join(". ")}`
                : `${session.title} không có thuốc cần uống.`;

            return (
              <section
                key={session.period}
                className={`card flex flex-col justify-between overflow-hidden ${
                  isTaken ? "border-[#bbf7d0]" : "border-border"
                }`}
              >
                <div>
                  <div
                    className={`flex items-center justify-between border-b px-4 py-3.5 ${
                      isTaken
                        ? "border-[#bbf7d0] bg-safe-bg"
                        : "border-border bg-bg-subtle"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Icon
                        className={`h-5 w-5 ${
                          isTaken ? "text-safe-fg" : "text-primary"
                        }`}
                        aria-hidden
                      />
                      <div>
                        <h2
                          className={`font-bold text-ink ${
                            largeText ? "text-xl" : "text-base"
                          }`}
                        >
                          {session.title}
                        </h2>
                        <p className="text-xs text-ink-muted">
                          {session.timeHint}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => speakVietnamese(sessionSpeech)}
                      className="rounded-md border border-border bg-bg p-2 text-primary hover:bg-surface-highlight"
                      title={`Nghe đọc ${session.title}`}
                      aria-label={`Nghe đọc ${session.title}`}
                    >
                      <Volume2 className="h-4 w-4" aria-hidden />
                    </button>
                  </div>

                  <div className="space-y-3 p-4">
                    {session.drugs.length === 0 ? (
                      <p className="py-6 text-center text-xs text-ink-muted">
                        Không có thuốc uống buổi này
                      </p>
                    ) : (
                      session.drugs.map((drug) => (
                        <div
                          key={drug.key}
                          className="rounded-md border border-border bg-bg-subtle/60 p-3"
                        >
                          <p
                            className={`font-bold text-ink ${
                              largeText ? "text-lg" : "text-sm"
                            }`}
                          >
                            {drug.brand_name}
                          </p>
                          <p className="mt-0.5 font-semibold text-primary">
                            Liều: {drug.dose_text}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {drug.instruction}
                          </p>
                          {drug.separation_note ? (
                            <p className="mt-1 rounded bg-warning-bg px-2 py-1 text-xs font-medium text-warning-fg">
                              {drug.separation_note}
                            </p>
                          ) : null}
                          {drug.drug_code ? (
                            <Link
                              href={`/drugs/${encodeURIComponent(drug.drug_code)}`}
                              target="_blank"
                              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-accessible hover:underline"
                            >
                              <BookOpen className="h-3 w-3" aria-hidden />
                              Thông tin thuốc
                            </Link>
                          ) : null}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {session.drugs.length > 0 ? (
                  <div className="space-y-2 border-t border-border p-4">
                    <button
                      type="button"
                      disabled={savingPeriod === session.period || isCancelled}
                      onClick={() => handleSetDoseStatus(session.period, true)}
                      className={`flex w-full items-center justify-center gap-2 rounded-md font-bold transition-colors disabled:opacity-50 ${
                        largeText ? "py-4 text-lg" : "py-3 text-sm"
                      } ${
                        isTaken
                          ? "border border-[#bbf7d0] bg-safe-bg text-safe-fg"
                          : "bg-primary text-white hover:bg-primary-hover"
                      }`}
                    >
                      <CheckCircle2 className="h-5 w-5" aria-hidden />
                      {isTaken
                        ? "Đã uống xong"
                        : isMissed
                          ? "Đã uống bù"
                          : "Đã uống"}
                    </button>

                    {!isCancelled && !isTaken ? (
                      <button
                        type="button"
                        disabled={savingPeriod === session.period}
                        onClick={() => handleSetDoseStatus(session.period, false)}
                        className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                          isMissed
                            ? "border-[#fecaca] bg-critical-bg text-critical-fg"
                            : "border-border bg-bg text-ink-muted hover:border-[#fecaca] hover:bg-critical-bg/50 hover:text-critical-fg"
                        }`}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden />
                        {isMissed ? "Đã ghi nhận bỏ lỡ cữ này" : "Báo bỏ lỡ cữ này"}
                      </button>
                    ) : null}

                    {isTaken && checkin?.taken_at ? (
                      <p className="text-center text-xs font-medium text-safe-fg">
                        Đã uống lúc {formatDateTimeVi(checkin.taken_at)}
                      </p>
                    ) : isMissed && checkin?.taken_at ? (
                      <p className="text-center text-xs font-medium text-critical-fg">
                        Ghi nhận bỏ lỡ lúc {formatDateTimeVi(checkin.taken_at)}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>

        {/* Ghi nhanh chỉ số tại nhà */}
        <HomeVitalsCard
          shareToken={shareToken}
          initialVitals={initialVitals}
          largeText={largeText}
        />

        {/* Khung kiểm tra thuốc mua ngoài ngay trong Sổ thuốc */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-highlight px-5 py-4">
            <div className="flex items-center gap-2">
              <ScanLine className="h-5 w-5 text-primary" aria-hidden />
              <div>
                <h2 className="text-base font-bold text-ink">
                  Kiểm tra thuốc mua ngoài
                </h2>
                <p className="text-xs text-ink-muted">
                  Chụp vỉ thuốc mua thêm ở tiệm để xem có uống chung được với
                  đơn này không.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowOutsideChecker((prev) => !prev)}
              className="rounded-md border border-border-accent bg-bg px-4 py-2 text-xs font-bold text-primary hover:bg-accent"
            >
              {showOutsideChecker ? "Thu gọn" : "Kiểm tra ngay"}
            </button>
          </div>
          {showOutsideChecker ? (
            <div className="p-5">
              <OutsideMedicineChecker
                mode="PILLBOX"
                shareToken={shareToken}
                catalogDrugs={catalogDrugs}
                ingredients={outsideClinicalContext?.ingredients ?? []}
                drugIngredients={outsideClinicalContext?.drugIngredients ?? []}
                interactions={outsideClinicalContext?.interactions ?? []}
                fixedPatient={outsideClinicalContext?.patient ?? null}
                fixedPrescriptionItems={outsideClinicalContext?.existingItems ?? []}
                currentYear={outsideClinicalContext?.currentYear ?? currentYear}
                compact
              />
            </div>
          ) : null}
        </section>

        {/* Lời dặn & Mã thanh toán */}
        <section className="grid gap-5 md:grid-cols-12">
          <div className="card p-5 md:col-span-7">
            <div className="flex items-center gap-2 text-primary">
              <Sparkles className="h-4 w-4" aria-hidden />
              <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                Lời dặn của bác sĩ &amp; dược sĩ
              </h2>
            </div>
            <p className="mt-3 whitespace-pre-line leading-relaxed text-ink">
              {prescription.counseling_note ||
                "Uống thuốc đúng giờ, đủ liều theo lịch phía trên. Liên hệ ngay phòng khám nếu xuất hiện nổi mẩn, khó thở hoặc đau bụng."}
            </p>
          </div>

          <div className="card flex flex-col items-center justify-between p-5 text-center md:col-span-5">
            <div className="flex items-center gap-1.5 text-primary">
              <CreditCard className="h-4 w-4" aria-hidden />
              <h2 className="text-xs font-bold uppercase tracking-wide">
                Mã chuyển khoản tiền thuốc
              </h2>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={vietQrUrl}
              width={192}
              height={192}
              alt={`Mã chuyển khoản thanh toán đơn ${prescription.code}`}
              className="my-3 h-48 w-48 rounded-md border border-border bg-white object-contain p-1"
            />
            <div className="space-y-0.5 text-xs text-ink-muted">
              <p className="font-semibold text-ink">{bankAccountName}</p>
              <p className="font-mono">
                STK: {bankAccount} ({bankBin})
              </p>
              <p className="font-mono text-sm font-bold text-primary">
                {formatVnd(Number(prescription.total_amount))}
              </p>
            </div>
          </div>
        </section>

        <p className="no-print border-t border-border pt-4 text-center text-xs leading-5 text-ink-muted">
          {MEDICAL_DISCLAIMER_TEXT}
        </p>
      </div>
    </div>
  );
}
