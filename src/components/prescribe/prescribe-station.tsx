"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FlaskConical,
  KeyRound,
  Loader2,
  PackageCheck,
  Pill,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from "lucide-react";

import type {
  SafetyReport,
  ScheduleSlot,
} from "@/lib/clinical/safety-engine";
import type { Drug, Patient, Prescription } from "@/lib/types";

export interface CatalogDrugView extends Drug {
  available_stock: number;
  expired_stock: number;
  ingredients: Array<{ code: string; name: string; amount_mg: number }>;
}

export interface RecentPrescriptionView extends Prescription {
  patient_name: string;
}

interface DraftLine {
  key: string;
  drug_id: string;
  dose_units_per_take: number;
  doses_per_day: number;
  days_supply: number;
}

interface StockCheckItem {
  drug_id: string;
  brand_name: string;
  unit: string;
  required_quantity: number;
  available_valid_stock: number;
  expired_locked_stock: number;
  sufficient: boolean;
  line_total: number;
}

interface EvaluateApiResponse {
  safety_report: SafetyReport;
  schedule_plan: ScheduleSlot[];
  stock_checks: StockCheckItem[];
  all_stock_sufficient: boolean;
  total_amount: number;
  error?: string;
}

interface DispenseAllocation {
  drug_id: string;
  brand_name: string;
  quantity: number;
  batches: Array<{
    batch_id: string;
    batch_number: string;
    expiry_date: string;
    quantity_taken?: number;
    quantity?: number;
  }>;
}

interface DispenseResult {
  prescription: Prescription;
  allocations: DispenseAllocation[];
  counseling_source: "gemini" | "deterministic_fallback";
}

interface DoctorPassIssued {
  prescriptionId: string;
  code: string;
  pin: string;
  expires_at: string;
  doctor_pass_path: string;
}

interface PrescribeStationProps {
  patients: Patient[];
  catalogDrugs: CatalogDrugView[];
  initialRecentPrescriptions: RecentPrescriptionView[];
  initialPatientId?: string;
  currentYear: number;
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

export function PrescribeStation({
  patients,
  catalogDrugs,
  initialRecentPrescriptions,
  initialPatientId,
  currentYear,
}: PrescribeStationProps) {
  const defaultPatientId = useMemo(() => {
    if (
      initialPatientId &&
      patients.some((p) => p.id === initialPatientId)
    ) {
      return initialPatientId;
    }
    return patients[0]?.id ?? "";
  }, [initialPatientId, patients]);

  const [selectedPatientId, setSelectedPatientId] = useState(defaultPatientId);
  const [diagnosisNote, setDiagnosisNote] = useState("");
  const [drugPickerId, setDrugPickerId] = useState(catalogDrugs[0]?.id ?? "");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [overrideReason, setOverrideReason] = useState("");
  const [generateAiCounseling, setGenerateAiCounseling] = useState(true);

  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalResult, setEvalResult] = useState<EvaluateApiResponse | null>(null);

  const [dispensing, setDispensing] = useState(false);
  const [dispenseError, setDispenseError] = useState<string | null>(null);
  const [dispenseResult, setDispenseResult] = useState<DispenseResult | null>(null);

  const [recentPrescriptions, setRecentPrescriptions] = useState<
    RecentPrescriptionView[]
  >(initialRecentPrescriptions);
  const [issuingPassId, setIssuingPassId] = useState<string | null>(null);
  const [issuedPass, setIssuedPass] = useState<DoctorPassIssued | null>(null);
  const [passError, setPassError] = useState<string | null>(null);

  const drugById = useMemo(
    () => new Map(catalogDrugs.map((d) => [d.id, d])),
    [catalogDrugs],
  );
  const drugByCode = useMemo(
    () => new Map(catalogDrugs.map((d) => [d.code, d])),
    [catalogDrugs],
  );
  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? null,
    [patients, selectedPatientId],
  );

  // Live evaluation (debounced 250ms)
  const evalSeqRef = useRef(0);
  useEffect(() => {
    if (!selectedPatientId || lines.length === 0) {
      evalSeqRef.current += 1;
      return;
    }

    const seq = ++evalSeqRef.current;
    const timer = setTimeout(async () => {
      setEvaluating(true);
      setEvalError(null);
      try {
        const res = await fetch("/api/prescriptions/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            patient_id: selectedPatientId,
            items: lines.map((l) => ({
              drug_id: l.drug_id,
              dose_units_per_take: l.dose_units_per_take,
              doses_per_day: l.doses_per_day,
              days_supply: l.days_supply,
            })),
          }),
        });
        const data = (await res.json()) as EvaluateApiResponse;
        if (seq !== evalSeqRef.current) return;
        if (!res.ok) {
          setEvalError(data.error ?? "Không thể kiểm duyệt đơn thuốc.");
          setEvalResult(null);
        } else {
          setEvalResult(data);
        }
      } catch {
        if (seq !== evalSeqRef.current) return;
        setEvalError("Lỗi kết nối máy chủ khi kiểm duyệt dược lý.");
      } finally {
        if (seq === evalSeqRef.current) {
          setEvaluating(false);
        }
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [selectedPatientId, lines]);

  const handleAddDrug = useCallback(
    (drugIdToAdd?: string) => {
      const id = drugIdToAdd ?? drugPickerId;
      const drug = drugById.get(id);
      if (!drug) return;
      setDispenseResult(null);
      setDispenseError(null);
      setLines((prev) => {
        if (prev.some((item) => item.drug_id === drug.id)) {
          return prev;
        }
        return [
          ...prev,
          {
            key: `${drug.id}-${Date.now()}`,
            drug_id: drug.id,
            dose_units_per_take: 1,
            doses_per_day: drug.default_doses_per_day || 2,
            days_supply: 5,
          },
        ];
      });
    },
    [drugById, drugPickerId],
  );

  const handleUpdateLine = (
    drugId: string,
    field: "dose_units_per_take" | "doses_per_day" | "days_supply",
    rawValue: string,
  ) => {
    const val = Number(rawValue);
    if (Number.isNaN(val)) return;
    setLines((prev) =>
      prev.map((l) => (l.drug_id === drugId ? { ...l, [field]: val } : l)),
    );
  };

  const handleRemoveLine = (drugId: string) => {
    setLines((prev) => {
      const next = prev.filter((l) => l.drug_id !== drugId);
      if (next.length === 0) {
        setEvalResult(null);
        setEvalError(null);
        setEvaluating(false);
      }
      return next;
    });
  };

  // 4 Kịch bản demo lâm sàng 1 chạm cho hội đồng chấm thi
  const applyDemoScenario = (
    scenario: "PARACETAMOL_OVERDOSE" | "WARFARIN_DDI" | "SEPARATION" | "ALLERGY",
  ) => {
    setDispenseResult(null);
    setDispenseError(null);
    setOverrideReason("");

    if (scenario === "PARACETAMOL_OVERDOSE") {
      const p1 = drugByCode.get("PANADOL_EXTRA");
      const p2 = drugByCode.get("DECOLGEN_FORTE");
      const p3 = drugByCode.get("HAPACOL_650");
      setDiagnosisNote("Cảm cúm, sốt cao kèm đau nhức đầu (Test quá liều hoạt chất ẩn)");
      const items: DraftLine[] = [];
      if (p1) {
        items.push({
          key: `sc-${p1.id}`,
          drug_id: p1.id,
          dose_units_per_take: 2,
          doses_per_day: 3,
          days_supply: 3,
        });
      }
      if (p2) {
        items.push({
          key: `sc-${p2.id}`,
          drug_id: p2.id,
          dose_units_per_take: 1,
          doses_per_day: 3,
          days_supply: 3,
        });
      } else if (p3) {
        items.push({
          key: `sc-${p3.id}`,
          drug_id: p3.id,
          dose_units_per_take: 1,
          doses_per_day: 3,
          days_supply: 3,
        });
      }
      setLines(items);
      return;
    }

    if (scenario === "WARFARIN_DDI") {
      const w = drugByCode.get("COUMADIN_5");
      const ibu = drugByCode.get("BRUFEN_400");
      setDiagnosisNote("Rung nhĩ dùng chống đông + Đau khớp gối (Test tương tác nặng DDI)");
      const items: DraftLine[] = [];
      if (w) {
        items.push({
          key: `sc-${w.id}`,
          drug_id: w.id,
          dose_units_per_take: 1,
          doses_per_day: 1,
          days_supply: 5,
        });
      }
      if (ibu) {
        items.push({
          key: `sc-${ibu.id}`,
          drug_id: ibu.id,
          dose_units_per_take: 1,
          doses_per_day: 3,
          days_supply: 5,
        });
      }
      setLines(items);
      return;
    }

    if (scenario === "SEPARATION") {
      const levo = drugByCode.get("BERLTHYROX_100");
      const cal = drugByCode.get("CALCIUM_D3");
      const amlo = drugByCode.get("AMLOR_5");
      setDiagnosisNote("Suy giáp + Loãng xương + Tăng huyết áp (Test tự động tách giờ ≥4h)");
      const items: DraftLine[] = [];
      if (levo) {
        items.push({
          key: `sc-${levo.id}`,
          drug_id: levo.id,
          dose_units_per_take: 1,
          doses_per_day: 1,
          days_supply: 7,
        });
      }
      if (cal) {
        items.push({
          key: `sc-${cal.id}`,
          drug_id: cal.id,
          dose_units_per_take: 1,
          doses_per_day: 1,
          days_supply: 7,
        });
      }
      if (amlo) {
        items.push({
          key: `sc-${amlo.id}`,
          drug_id: amlo.id,
          dose_units_per_take: 1,
          doses_per_day: 1,
          days_supply: 7,
        });
      }
      setLines(items);
      return;
    }

    if (scenario === "ALLERGY") {
      const allergicPatient = patients.find((p) =>
        (p.allergies ?? []).some((a) => a.toUpperCase() === "AMOXICILLIN"),
      );
      if (allergicPatient) {
        setSelectedPatientId(allergicPatient.id);
      }
      const aug = drugByCode.get("AUGMENTIN_625");
      setDiagnosisNote("Viêm họng cấp (Test chặn dị ứng Amoxicillin)");
      if (aug) {
        setLines([
          {
            key: `sc-${aug.id}`,
            drug_id: aug.id,
            dose_units_per_take: 1,
            doses_per_day: 2,
            days_supply: 5,
          },
        ]);
      }
    }
  };

  const requiresOverride = evalResult?.safety_report.requires_override ?? false;
  const overrideValid = !requiresOverride || overrideReason.trim().length >= 10;
  const stockSufficient = evalResult?.all_stock_sufficient ?? true;
  const canDispense =
    Boolean(selectedPatientId) &&
    lines.length > 0 &&
    !evaluating &&
    !dispensing &&
    Boolean(evalResult) &&
    overrideValid &&
    stockSufficient;

  const handleDispense = async () => {
    if (!canDispense) return;
    setDispensing(true);
    setDispenseError(null);
    setDispenseResult(null);

    try {
      const res = await fetch("/api/prescriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_id: selectedPatientId,
          diagnosis_note: diagnosisNote,
          items: lines.map((l) => ({
            drug_id: l.drug_id,
            dose_units_per_take: l.dose_units_per_take,
            doses_per_day: l.doses_per_day,
            days_supply: l.days_supply,
          })),
          override_reason: requiresOverride ? overrideReason.trim() : "",
          generate_ai_counseling: generateAiCounseling,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDispenseError(data.error ?? "Không thể xuất đơn thuốc.");
      } else {
        const result = data as DispenseResult;
        setDispenseResult(result);
        setRecentPrescriptions((prev) => [
          {
            ...result.prescription,
            patient_name: selectedPatient?.full_name ?? "Bệnh nhân",
          },
          ...prev,
        ]);
        setLines([]);
        setEvalResult(null);
        setEvalError(null);
        setEvaluating(false);
        setDiagnosisNote("");
        setOverrideReason("");
      }
    } catch {
      setDispenseError("Lỗi kết nối máy chủ khi xuất đơn và trừ kho FEFO.");
    } finally {
      setDispensing(false);
    }
  };

  const handleIssueDoctorPass = async (prescriptionId: string, code: string) => {
    setIssuingPassId(prescriptionId);
    setPassError(null);
    try {
      const res = await fetch(`/api/prescriptions/${prescriptionId}/doctor-pass`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setPassError(data.error ?? "Không thể tạo mã Doctor Pass.");
      } else {
        setIssuedPass({
          prescriptionId,
          code,
          pin: data.pin,
          expires_at: data.expires_at,
          doctor_pass_path: data.doctor_pass_path,
        });
      }
    } catch {
      setPassError("Lỗi mạng khi tạo mã Doctor Pass.");
    } finally {
      setIssuingPassId(null);
    }
  };

  const stockCheckMap = useMemo(() => {
    const map = new Map<string, StockCheckItem>();
    for (const sc of evalResult?.stock_checks ?? []) {
      map.set(sc.drug_id, sc);
    }
    return map;
  }, [evalResult]);

  const totalAmountDisplay = useMemo(() => {
    if (evalResult) return evalResult.total_amount;
    return lines.reduce((sum, l) => {
      const d = drugById.get(l.drug_id);
      const qty = Math.ceil(
        l.dose_units_per_take * l.doses_per_day * l.days_supply,
      );
      return sum + qty * Number(d?.unit_price ?? 0);
    }, 0);
  }, [evalResult, lines, drugById]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-accent px-3 py-1 text-xs font-semibold text-primary">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Kiểm duyệt Hoạt chất 100% Xác định + FEFO Nguyên tử
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
            Trạm Kê đơn An toàn
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Tự động cộng dồn hàm lượng hoạt chất gốc, rà soát dị ứng, tương tác
            hai chiều, xếp lịch tách giờ và khóa xuất kho theo lô cận hạn còn hiệu lực.
          </p>
        </div>

        {/* 1-click Demo Scenarios */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => applyDemoScenario("PARACETAMOL_OVERDOSE")}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-accent hover:text-primary"
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden />
            Test Quá liều Para
          </button>
          <button
            type="button"
            onClick={() => applyDemoScenario("WARFARIN_DDI")}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-accent hover:text-primary"
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden />
            Test Tương tác Nặng
          </button>
          <button
            type="button"
            onClick={() => applyDemoScenario("SEPARATION")}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-accent hover:text-primary"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden />
            Test Tách giờ 4h
          </button>
          <button
            type="button"
            onClick={() => applyDemoScenario("ALLERGY")}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-accent hover:text-primary"
          >
            <AlertOctagon className="h-3.5 w-3.5" aria-hidden />
            Test Dị ứng
          </button>
        </div>
      </div>

      {/* Doctor Pass Issued Modal/Banner */}
      {issuedPass ? (
        <div className="card border-border-accent bg-accent/50 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-primary">
                <KeyRound className="h-5 w-5" aria-hidden />
                <h2 className="text-base font-bold">
                  Đã cấp Thẻ Bác sĩ Zero-Trust (Doctor Pass) — Đơn {issuedPass.code}
                </h2>
              </div>
              <p className="mt-1 text-sm text-ink-muted">
                Mã PIN chỉ hiển thị MỘT LẦN và tự hủy sau 15 phút (hết hạn lúc{" "}
                <strong className="text-ink">
                  {formatDateTimeVi(issuedPass.expires_at)}
                </strong>
                ).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-lg border border-border-accent bg-bg px-4 py-2 text-center">
                <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Mã PIN 4 số
                </p>
                <p className="font-mono text-2xl font-bold tracking-[0.25em] text-primary">
                  {issuedPass.pin}
                </p>
              </div>
              <Link
                href={issuedPass.doctor_pass_path}
                target="_blank"
                className="btn-primary text-sm"
              >
                Mở trang Doctor Pass
                <ExternalLink className="h-4 w-4" aria-hidden />
              </Link>
              <button
                type="button"
                onClick={() => setIssuedPass(null)}
                className="rounded-lg border border-border bg-bg px-3 py-2 text-sm font-medium text-ink-muted hover:text-ink"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {passError ? (
        <div className="rounded-lg border border-critical-fg/30 bg-critical-bg px-4 py-3 text-sm font-medium text-critical-fg">
          {passError}
        </div>
      ) : null}

      {/* Dispense Success Panel */}
      {dispenseResult ? (
        <div className="card border-safe-fg/30 bg-safe-bg/40 p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-safe-fg">
                <PackageCheck className="h-5 w-5" aria-hidden />
                <h2 className="text-base font-bold">
                  Xuất đơn &amp; Trừ kho FEFO nguyên tử thành công —{" "}
                  <span className="font-mono">{dispenseResult.prescription.code}</span>
                </h2>
              </div>
              <p className="text-sm text-ink">
                Tổng tiền:{" "}
                <strong>{formatVnd(dispenseResult.prescription.total_amount)}</strong>{" "}
                · Trợ lý lời dặn:{" "}
                <span className="badge bg-bg text-ink-muted border border-border">
                  {dispenseResult.counseling_source === "gemini"
                    ? "Gemini API (Đã kiểm định Zod)"
                    : "Mẫu lâm sàng xác định (Fallback)"}
                </span>
              </p>

              {dispenseResult.allocations.length > 0 ? (
                <div className="mt-2 space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Phân bổ Lô FEFO đã xuất (ưu tiên hạn gần nhất còn hiệu lực):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {dispenseResult.allocations.map((alloc) => (
                      <div
                        key={alloc.drug_id}
                        className="rounded-lg border border-border bg-bg px-3 py-2 text-xs"
                      >
                        <p className="font-semibold text-ink">{alloc.brand_name}</p>
                        <div className="mt-1 space-y-0.5 font-mono text-[11px] text-ink-muted">
                          {(alloc.batches ?? []).map((b) => (
                            <p key={b.batch_id}>
                              Lô {b.batch_number} · HSD {b.expiry_date} · Xuất{" "}
                              <strong className="text-primary">
                                {b.quantity_taken ?? b.quantity ?? 0}
                              </strong>
                            </p>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              {dispenseResult.prescription.share_token ? (
                <Link
                  href={`/p/${dispenseResult.prescription.share_token}`}
                  target="_blank"
                  className="btn-primary text-sm"
                >
                  Mở Sổ Thuốc Số (VietQR &amp; In)
                  <ExternalLink className="h-4 w-4" aria-hidden />
                </Link>
              ) : null}
              <button
                type="button"
                disabled={issuingPassId === dispenseResult.prescription.id}
                onClick={() =>
                  handleIssueDoctorPass(
                    dispenseResult.prescription.id,
                    dispenseResult.prescription.code,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-accent bg-bg px-3.5 py-2 text-sm font-semibold text-primary hover:bg-accent"
              >
                <KeyRound className="h-4 w-4" aria-hidden />
                Cấp Doctor Pass (15p)
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main 2-Column Prescribe Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Patient + Drug Line Editor */}
        <div className="space-y-5 lg:col-span-7">
          {/* Patient Selection Card */}
          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-primary" aria-hidden />
                <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                  1. Hồ sơ Bệnh nhân &amp; Chẩn đoán
                </h2>
              </div>
              <Link
                href="/dashboard/patients"
                className="text-xs font-semibold text-primary hover:underline"
              >
                Quản lý bệnh nhân →
              </Link>
            </div>

            {patients.length === 0 ? (
              <p className="mt-3 text-sm text-ink-muted">
                Chưa có bệnh nhân nào. Vui lòng thêm bệnh nhân trước khi kê đơn.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="patient-select"
                    className="block text-xs font-semibold text-ink-muted"
                  >
                    Chọn bệnh nhân
                  </label>
                  <select
                    id="patient-select"
                    value={selectedPatientId}
                    onChange={(e) => setSelectedPatientId(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink focus:border-primary"
                  >
                    {patients.map((p) => {
                      const age = p.birth_year ? currentYear - p.birth_year : null;
                      return (
                        <option key={p.id} value={p.id}>
                          {p.full_name}
                          {age !== null ? ` (${age} tuổi)` : ""}
                          {p.weight_kg ? ` — ${p.weight_kg} kg` : ""}
                          {p.allergies && p.allergies.length > 0
                            ? ` [Dị ứng: ${p.allergies.join(", ")}]`
                            : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {selectedPatient ? (
                  <div className="rounded-lg border border-border bg-bg-subtle p-3.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-ink">
                          {selectedPatient.full_name}
                        </p>
                        <p className="text-xs text-ink-muted">
                          Năm sinh: {selectedPatient.birth_year ?? "—"} (
                          {selectedPatient.birth_year
                            ? `${currentYear - selectedPatient.birth_year} tuổi`
                            : "—"}
                          ) · Cân nặng:{" "}
                          <strong className="text-ink">
                            {selectedPatient.weight_kg ?? "—"} kg
                          </strong>{" "}
                          · SĐT: {selectedPatient.phone || "—"}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedPatient.allergies &&
                        selectedPatient.allergies.length > 0 ? (
                          selectedPatient.allergies.map((code) => (
                            <span key={code} className="badge badge-critical">
                              <AlertOctagon className="h-3 w-3" aria-hidden />
                              Dị ứng: {code}
                            </span>
                          ))
                        ) : (
                          <span className="badge badge-safe">
                            Chưa ghi nhận dị ứng
                          </span>
                        )}
                      </div>
                    </div>
                    {selectedPatient.notes ? (
                      <p className="mt-2 border-t border-border pt-2 text-xs text-ink-muted">
                        Ghi chú lâm sàng: {selectedPatient.notes}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="diagnosis-note"
                    className="block text-xs font-semibold text-ink-muted"
                  >
                    Chẩn đoán / Ghi chú lâm sàng
                  </label>
                  <input
                    id="diagnosis-note"
                    type="text"
                    value={diagnosisNote}
                    onChange={(e) => setDiagnosisNote(e.target.value)}
                    placeholder="VD: Viêm họng cấp, sốt cao / Tăng huyết áp vô căn..."
                    className="mt-1.5 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Drug Picker & Line Items Card */}
          <div className="card p-5">
            <div className="flex items-center gap-2">
              <Pill className="h-4 w-4 text-primary" aria-hidden />
              <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                2. Danh mục Thuốc trong đơn
              </h2>
            </div>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <select
                aria-label="Chọn biệt dược thêm vào đơn"
                value={drugPickerId}
                onChange={(e) => setDrugPickerId(e.target.value)}
                className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
              >
                {catalogDrugs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.brand_name} — Tồn còn hạn: {d.available_stock} {d.unit} (
                    {formatVnd(d.unit_price)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleAddDrug()}
                className="btn-primary shrink-0 text-sm"
              >
                <Plus className="h-4 w-4" aria-hidden />
                Thêm thuốc
              </button>
            </div>

            {/* Line Items Table / Cards */}
            {lines.length === 0 ? (
              <div className="mt-4 rounded-lg border border-dashed border-border bg-bg-subtle p-8 text-center">
                <Pill className="mx-auto h-7 w-7 text-ink-muted/60" aria-hidden />
                <p className="mt-2 text-sm font-medium text-ink">
                  Chưa có thuốc nào trong đơn
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Chọn thuốc từ danh mục phía trên hoặc bấm 1 trong 4 nút{" "}
                  <strong>Test kịch bản</strong> ở góc trên phải để kiểm thử Safety Engine.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {lines.map((line) => {
                  const drug = drugById.get(line.drug_id);
                  if (!drug) return null;
                  const qty = Math.ceil(
                    line.dose_units_per_take *
                      line.doses_per_day *
                      line.days_supply,
                  );
                  const lineTotal = qty * Number(drug.unit_price);
                  const stockInfo = stockCheckMap.get(line.drug_id);
                  const isInsufficient = stockInfo ? !stockInfo.sufficient : qty > drug.available_stock;

                  return (
                    <div
                      key={line.key}
                      className={`rounded-lg border p-3.5 ${
                        isInsufficient
                          ? "border-critical-fg/40 bg-critical-bg/25"
                          : "border-border bg-bg-subtle/60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-ink">
                              {drug.brand_name}
                            </p>
                            <span className="font-mono text-[11px] text-ink-muted">
                              {drug.code}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            Hoạt chất:{" "}
                            {drug.ingredients.length > 0
                              ? drug.ingredients
                                  .map((i) => `${i.name} ${i.amount_mg}mg`)
                                  .join(" + ")
                              : "Chưa khai báo"}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.drug_id)}
                          className="rounded-md p-1.5 text-ink-muted hover:bg-critical-bg hover:text-critical-fg"
                          aria-label={`Xóa ${drug.brand_name}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div>
                          <label className="block text-[11px] font-medium text-ink-muted">
                            {drug.unit}/lần
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            max="20"
                            value={line.dose_units_per_take}
                            onChange={(e) =>
                              handleUpdateLine(
                                line.drug_id,
                                "dose_units_per_take",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-md border border-border bg-bg px-2.5 py-1.5 text-sm font-semibold text-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-ink-muted">
                            Số lần/ngày
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="4"
                            value={line.doses_per_day}
                            onChange={(e) =>
                              handleUpdateLine(
                                line.drug_id,
                                "doses_per_day",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-md border border-border bg-bg px-2.5 py-1.5 text-sm font-semibold text-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-ink-muted">
                            Số ngày dùng
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="90"
                            value={line.days_supply}
                            onChange={(e) =>
                              handleUpdateLine(
                                line.drug_id,
                                "days_supply",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-md border border-border bg-bg px-2.5 py-1.5 text-sm font-semibold text-ink"
                          />
                        </div>
                        <div className="flex flex-col justify-end rounded-md border border-border bg-bg px-2.5 py-1.5">
                          <span className="text-[11px] text-ink-muted">
                            Tổng: <strong>{qty}</strong> {drug.unit}
                          </span>
                          <span className="font-mono text-xs font-bold text-primary">
                            {formatVnd(lineTotal)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className={
                            isInsufficient
                              ? "font-semibold text-critical-fg"
                              : "text-ink-muted"
                          }
                        >
                          Tồn khả dụng còn hạn:{" "}
                          <strong>
                            {stockInfo?.available_valid_stock ?? drug.available_stock}
                          </strong>{" "}
                          {drug.unit}
                          {drug.expired_stock > 0
                            ? ` (Đã khóa ${drug.expired_stock} ${drug.unit} quá hạn)`
                            : ""}
                        </span>
                        {isInsufficient ? (
                          <span className="badge badge-critical">
                            Thiếu tồn kho còn hạn!
                          </span>
                        ) : (
                          <span className="badge badge-safe">Đủ tồn FEFO</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Summary & Counseling Toggle */}
            <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={generateAiCounseling}
                  onChange={(e) => setGenerateAiCounseling(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
                Tự động biên tập lời dặn dò bệnh nhân (Gemini + Fallback)
              </label>

              <div className="text-right">
                <span className="text-xs text-ink-muted">Tổng thanh toán dự kiến: </span>
                <span className="font-mono text-lg font-bold text-primary">
                  {formatVnd(totalAmountDisplay)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Real-Time Safety Monitor + Schedule + Dispense Action */}
        <div className="space-y-5 lg:col-span-5">
          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-primary" aria-hidden />
                <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                  3. Kiểm duyệt Dược lý Thời gian thực
                </h2>
              </div>
              {evaluating ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  Đang phân tích...
                </span>
              ) : null}
            </div>

            {evalError ? (
              <div className="mt-4 rounded-lg border border-critical-fg/30 bg-critical-bg p-3 text-sm text-critical-fg">
                {evalError}
              </div>
            ) : null}

            {!evalResult && !evaluating ? (
              <div className="mt-4 rounded-lg border border-border bg-bg-subtle p-5 text-center text-xs text-ink-muted">
                Thêm ít nhất 1 thuốc ở cột trái để kích hoạt bộ máy kiểm duyệt hoạt chất,
                tương tác và lịch tách giờ tự động.
              </div>
            ) : null}

            {evalResult ? (
              <div className="mt-4 space-y-4">
                {/* Overall Status Banner */}
                <div
                  className={`rounded-lg border p-3.5 ${
                    evalResult.safety_report.overall_status === "CRITICAL"
                      ? "border-critical-fg/40 bg-critical-bg text-critical-fg"
                      : evalResult.safety_report.overall_status === "WARNING"
                        ? "border-warning-fg/40 bg-warning-bg text-warning-fg"
                        : "border-safe-fg/40 bg-safe-bg text-safe-fg"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {evalResult.safety_report.overall_status === "CRITICAL" ? (
                      <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                    ) : evalResult.safety_report.overall_status === "WARNING" ? (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                    )}
                    <div>
                      <p className="text-sm font-bold">
                        {evalResult.safety_report.overall_status === "CRITICAL"
                          ? "CẢNH BÁO NGHIÊM TRỌNG — KHÓA XUẤT ĐƠN"
                          : evalResult.safety_report.overall_status === "WARNING"
                            ? "LƯU Ý DƯỢC LÝ — CẦN HƯỚNG DẪN TÁCH GIỜ"
                            : "ĐẠT CHUẨN AN TOÀN DƯỢC LÝ"}
                      </p>
                      <p className="mt-0.5 text-xs opacity-90">
                        {evalResult.safety_report.summary_text}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Detailed Alerts */}
                {evalResult.safety_report.alerts.length > 0 ? (
                  <div className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                      Chi tiết cảnh báo ({evalResult.safety_report.alerts.length})
                    </p>
                    {evalResult.safety_report.alerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="rounded-lg border border-border bg-bg p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-bold text-ink">{alert.title}</span>
                          <span
                            className={`badge ${
                              alert.severity === "CRITICAL"
                                ? "badge-critical"
                                : alert.severity === "WARNING"
                                  ? "badge-warning"
                                  : "badge-mild"
                            }`}
                          >
                            {alert.severity === "CRITICAL"
                              ? "NGHIÊM TRỌNG"
                              : alert.severity === "WARNING"
                                ? "CẢNH BÁO"
                                : "LƯU Ý NHẸ"}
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

                {/* Cumulative Active Ingredient Dose Bars */}
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                    Tổng liều cộng dồn theo Hoạt chất gốc
                  </p>
                  <div className="space-y-2">
                    {evalResult.safety_report.ingredient_doses.map((dose) => {
                      const barPct = Math.min(dose.percent_of_max, 100);
                      const barColor = dose.is_overdose
                        ? "bg-critical-fg"
                        : dose.percent_of_max >= 80
                          ? "bg-warning-fg"
                          : "bg-primary";
                      return (
                        <div
                          key={dose.ingredient_id}
                          className="rounded-lg border border-border bg-bg-subtle/60 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink">
                              {dose.ingredient_name}
                              {dose.is_duplicate ? (
                                <span className="ml-1.5 badge badge-warning">
                                  Trùng {dose.source_drugs.length} thuốc
                                </span>
                              ) : null}
                            </span>
                            <span
                              className={`font-mono font-bold ${
                                dose.is_overdose
                                  ? "text-critical-fg"
                                  : "text-ink"
                              }`}
                            >
                              {dose.daily_mg.toLocaleString("vi-VN")} /{" "}
                              {dose.effective_limit_mg.toLocaleString("vi-VN")} mg (
                              {dose.percent_of_max}%)
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-border">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <p className="mt-1 text-[11px] text-ink-muted">
                            Nguồn:{" "}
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

                {/* Automatic Separation Schedule */}
                {evalResult.schedule_plan.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-primary" aria-hidden />
                      <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                        Lịch uống tách giờ tự động
                      </p>
                    </div>
                    <div className="space-y-2">
                      {evalResult.schedule_plan.map((slot) => (
                        <div
                          key={slot.slot_id}
                          className="rounded-lg border border-border-accent bg-accent/35 p-2.5 text-xs"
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
                                className="rounded bg-bg px-2 py-1"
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

                {/* Override Lock Input if CRITICAL */}
                {requiresOverride ? (
                  <div className="rounded-lg border border-critical-fg/40 bg-critical-bg/40 p-3.5">
                    <label
                      htmlFor="override-reason"
                      className="block text-xs font-bold text-critical-fg"
                    >
                      Xác nhận vượt cảnh báo lâm sàng (Bắt buộc ≥ 10 ký tự)
                    </label>
                    <textarea
                      id="override-reason"
                      rows={2}
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Nhập lý do y khoa bắt buộc (sẽ được băm SHA-256 vào nhật ký kiểm toán)..."
                      className="mt-1.5 w-full rounded-md border border-critical-fg/40 bg-bg px-3 py-2 text-xs text-ink"
                    />
                    <p className="mt-1 text-[11px] text-critical-fg">
                      Hiện có {overrideReason.trim().length}/10 ký tự tối thiểu.
                    </p>
                  </div>
                ) : null}

                {dispenseError ? (
                  <div className="rounded-lg border border-critical-fg/40 bg-critical-bg p-3 text-xs font-semibold text-critical-fg">
                    {dispenseError}
                  </div>
                ) : null}

                {/* Dispense Action Button */}
                <button
                  type="button"
                  disabled={!canDispense}
                  onClick={handleDispense}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-bold transition-colors ${
                    canDispense
                      ? requiresOverride
                        ? "bg-critical-fg text-white hover:bg-critical-fg/90"
                        : "bg-primary text-white hover:bg-primary-hover"
                      : "cursor-not-allowed bg-border text-ink-muted"
                  }`}
                >
                  {dispensing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      Đang khóa lô &amp; xuất kho FEFO...
                    </>
                  ) : !stockSufficient ? (
                    "Không đủ tồn kho còn hạn để xuất"
                  ) : requiresOverride ? (
                    "Xác nhận Override &amp; Xuất kho FEFO"
                  ) : (
                    "Xuất đơn &amp; Trừ kho FEFO nguyên tử"
                  )}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Recent Dispensed Prescriptions Table */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-ink">
              Lịch sử Đơn thuốc đã xuất gần đây
            </h2>
            <p className="text-xs text-ink-muted">
              Mở Sổ Thuốc Số (VietQR + In A4/A5) hoặc cấp mã Thẻ Bác sĩ 15 phút ngay tại bảng này.
            </p>
          </div>
          <span className="font-mono text-xs text-ink-muted">
            {recentPrescriptions.length} đơn gần nhất
          </span>
        </div>

        {recentPrescriptions.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            Chưa có đơn thuốc nào được xuất từ cơ sở này.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-bg-subtle text-xs uppercase text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Mã đơn</th>
                  <th className="px-4 py-3">Bệnh nhân</th>
                  <th className="px-4 py-3">Mức an toàn</th>
                  <th className="px-4 py-3">Tổng tiền</th>
                  <th className="px-4 py-3">Thời điểm xuất</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {recentPrescriptions.map((rx) => (
                  <tr key={rx.id} className="hover:bg-bg-subtle/60">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-primary">
                      {rx.code}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{rx.patient_name}</p>
                      {rx.diagnosis_note ? (
                        <p className="max-w-xs truncate text-xs text-ink-muted">
                          {rx.diagnosis_note}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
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
                          ? "Override Lâm sàng"
                          : rx.safety_status === "WARNING"
                            ? "Lưu ý dược lý"
                            : "An toàn"}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">
                      {formatVnd(rx.total_amount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-muted">
                      {formatDateTimeVi(rx.dispensed_at ?? rx.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        {rx.share_token ? (
                          <Link
                            href={`/p/${rx.share_token}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-accent hover:text-primary"
                          >
                            Sổ thuốc số
                            <ExternalLink className="h-3 w-3" aria-hidden />
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          disabled={issuingPassId === rx.id}
                          onClick={() => handleIssueDoctorPass(rx.id, rx.code)}
                          className="inline-flex items-center gap-1 rounded-md border border-border-accent bg-accent/60 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-accent"
                        >
                          {issuingPassId === rx.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                          ) : (
                            <KeyRound className="h-3 w-3" aria-hidden />
                          )}
                          Doctor Pass
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}