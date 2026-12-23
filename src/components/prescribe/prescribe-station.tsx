"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  Baby,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  KeyRound,
  Loader2,
  Lock,
  PackageCheck,
  Pill,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from "lucide-react";

import { PatientSpecialBadges } from "@/components/patients/patient-special-badges";
import type { ClinicDoctor } from "@/lib/clinic-legal";
import { resolveDrugVisual } from "@/lib/clinical/drug-visuals";
import type {
  SafetyReport,
  ScheduleSlot,
} from "@/lib/clinical/safety-engine";
import { formatDateTimeVi, formatDateVi, formatVnd } from "@/lib/format-vi";
import { deduplicatePatients } from "@/lib/patient-dedup";
import { parsePatientProfile } from "@/lib/patient-profile";
import type { Drug, Patient, Prescription } from "@/lib/types";

import { AiDraftBanner, type AiDraftBannerItem } from "./ai-draft-banner";
import { CdssTriagePanel } from "./cdss-triage-panel";
import { PatientSearchCombobox } from "./patient-search-combobox";
import {
  PrescriptionHistoryTable,
  type RecentPrescriptionView,
} from "./prescription-history-table";
import { QuickPatientModal } from "./quick-patient-modal";
import { SafetyMonitorPanel } from "./safety-monitor-panel";

export interface CatalogDrugView extends Drug {
  available_stock: number;
  expired_stock: number;
  ingredients: Array<{ code: string; name: string; amount_mg: number }>;
}

export type { RecentPrescriptionView };

interface DraftLine {
  key: string;
  drug_id: string;
  dose_units_per_take: number;
  doses_per_day: number;
  days_supply: number;
  morning_noon_evening?: { sang: number; trua: number; toi: number };
  usage_note?: string;
}

interface SuggestDraftApiItem {
  drugId: string;
  brandName: string;
  unit: string;
  sang: number;
  trua: number;
  toi: number;
  soNgay: number;
  soLuong: number;
  dose_units_per_take: number;
  doses_per_day: number;
  days_supply: number;
  cachDung: string;
  lyDo: string;
}

interface SuggestDraftApiResponse {
  ok?: boolean;
  fallback?: boolean;
  message?: string;
  error?: string;
  tomTatChoBacSi?: string;
  items?: SuggestDraftApiItem[];
}

function formatSchedulePills(
  perTake: number,
  perDay: number,
  custom?: { sang: number; trua: number; toi: number },
): string {
  const s = custom?.sang ?? (perDay >= 1 ? perTake : 0);
  const t = custom?.trua ?? (perDay >= 3 ? perTake : 0);
  const e = custom?.toi ?? (perDay >= 2 ? perTake : 0);
  return `Sáng ${s} · Trưa ${t} · Tối ${e}`;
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

interface TemporaryCodeIssued {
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
  doctors: ClinicDoctor[];
  isClinicVerified: boolean;
  todayStr: string;
  defaultValidUntilStr: string;
  initialPatientId?: string;
  initialDrugCode?: string;
  currentYear: number;
}

export function PrescribeStation({
  patients,
  catalogDrugs,
  initialRecentPrescriptions,
  doctors,
  isClinicVerified,
  defaultValidUntilStr,
  initialPatientId,
  initialDrugCode,
  currentYear,
}: PrescribeStationProps) {
  const activeDoctors = useMemo(() => {
    const active = doctors.filter((d) => d.is_active);
    return active.length > 0 ? active : doctors;
  }, [doctors]);

  const [patientList, setPatientList] = useState<Patient[]>(() =>
    deduplicatePatients(patients),
  );

  const defaultPatientId = useMemo(() => {
    if (
      initialPatientId &&
      patientList.some((p) => p.id === initialPatientId)
    ) {
      return initialPatientId;
    }
    return patientList[0]?.id ?? "";
  }, [initialPatientId, patientList]);

  const [selectedPatientId, setSelectedPatientId] = useState(defaultPatientId);
  const [quickPatientModal, setQuickPatientModal] = useState<{
    open: boolean;
    keyword: string;
  }>({ open: false, keyword: "" });
  const [quickPatientBanner, setQuickPatientBanner] = useState<string | null>(
    null,
  );
  const [selectedDoctorId, setSelectedDoctorId] = useState(
    activeDoctors[0]?.id ?? "",
  );
  const [diagnosisNote, setDiagnosisNote] = useState("");
  const [symptomNote, setSymptomNote] = useState("");
  const [validUntilDate, setValidUntilDate] = useState(defaultValidUntilStr);
  const [followUpDate, setFollowUpDate] = useState("");
  const [drugFilterQuery, setDrugFilterQuery] = useState("");
  const [drugPickerId, setDrugPickerId] = useState(() => {
    if (initialDrugCode) {
      const match = catalogDrugs.find(
        (d) => d.code.toUpperCase() === initialDrugCode.trim().toUpperCase(),
      );
      if (match) return match.id;
    }
    return catalogDrugs[0]?.id ?? "";
  });
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [suggestingDraft, setSuggestingDraft] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiDraftInfo, setAiDraftInfo] = useState<{
    tomTatChoBacSi: string;
    items: AiDraftBannerItem[];
  } | null>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [responsibilityConfirmed, setResponsibilityConfirmed] = useState(false);
  const [generateAiCounseling, setGenerateAiCounseling] = useState(true);

  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalResult, setEvalResult] = useState<EvaluateApiResponse | null>(
    null,
  );

  const [dispensing, setDispensing] = useState(false);
  const [dispenseError, setDispenseError] = useState<string | null>(null);
  const [dispenseResult, setDispenseResult] = useState<DispenseResult | null>(
    null,
  );
  const [cancelBanner, setCancelBanner] = useState<string | null>(null);

  const [recentPrescriptions, setRecentPrescriptions] = useState<
    RecentPrescriptionView[]
  >(initialRecentPrescriptions);
  const [issuingPassId, setIssuingPassId] = useState<string | null>(null);
  const [issuedPass, setIssuedPass] = useState<TemporaryCodeIssued | null>(
    null,
  );
  const [passError, setPassError] = useState<string | null>(null);

  const drugById = useMemo(
    () => new Map(catalogDrugs.map((d) => [d.id, d])),
    [catalogDrugs],
  );
  const drugByCode = useMemo(
    () => new Map(catalogDrugs.map((d) => [d.code, d])),
    [catalogDrugs],
  );
  const filteredCatalogDrugs = useMemo(() => {
    const normalize = (s: string) =>
      s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .trim();
    const q = normalize(drugFilterQuery);
    if (!q) return catalogDrugs;
    return catalogDrugs.filter(
      (d) =>
        normalize(d.brand_name).includes(q) ||
        normalize(d.code).includes(q) ||
        d.ingredients.some(
          (i) => normalize(i.name).includes(q) || normalize(i.code).includes(q),
        ),
    );
  }, [catalogDrugs, drugFilterQuery]);
  const selectedPickerDrug = drugById.get(drugPickerId) ?? null;
  const selectedPatient = useMemo(
    () => patientList.find((p) => p.id === selectedPatientId) ?? null,
    [patientList, selectedPatientId],
  );
  const selectedPatientNotes = useMemo(
    () => parsePatientProfile(selectedPatient?.notes),
    [selectedPatient],
  );

  // Tự động kiểm tra an toàn mỗi khi đổi bệnh nhân hoặc danh sách thuốc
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
          setEvalError(data.error ?? "Không thể kiểm tra đơn thuốc.");
          setEvalResult(null);
        } else {
          setEvalResult(data);
        }
      } catch {
        if (seq !== evalSeqRef.current) return;
        setEvalError("Lỗi kết nối máy chủ khi kiểm tra an toàn thuốc.");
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
      prev.map((l) =>
        l.drug_id === drugId
          ? {
              ...l,
              [field]: val,
              morning_noon_evening:
                field === "days_supply" ? l.morning_noon_evening : undefined,
            }
          : l,
      ),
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

  // Kịch bản thử nhanh thực tế
  const applyDemoScenario = (
    scenario:
      | "PARACETAMOL_OVERDOSE"
      | "WARFARIN_DDI"
      | "PREGNANCY"
      | "ALLERGY",
  ) => {
    setDispenseResult(null);
    setDispenseError(null);
    setAiDraftInfo(null);
    setAiNotice(null);
    setOverrideReason("");
    setResponsibilityConfirmed(false);

    if (scenario === "PARACETAMOL_OVERDOSE") {
      const p1 = drugByCode.get("PANADOL_EXTRA");
      const p2 = drugByCode.get("DECOLGEN_FORTE") ?? drugByCode.get("HAPACOL_650");
      setDiagnosisNote("Cảm cúm, sốt cao kèm đau đầu");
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
      }
      setLines(items);
      return;
    }

    if (scenario === "WARFARIN_DDI") {
      const w = drugByCode.get("COUMADIN_5");
      const ibu = drugByCode.get("BRUFEN_400");
      setDiagnosisNote("Đau khớp gối trên người đang dùng thuốc chống đông");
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

    if (scenario === "PREGNANCY") {
      const pregnantPatient = patientList.find(
        (p) => parsePatientProfile(p.notes).profile.isPregnant,
      );
      if (pregnantPatient) {
        setSelectedPatientId(pregnantPatient.id);
      }
      const ibu = drugByCode.get("BRUFEN_400");
      setDiagnosisNote("Đau nhức người (thử chặn thuốc thai kỳ)");
      if (ibu) {
        setLines([
          {
            key: `sc-${ibu.id}`,
            drug_id: ibu.id,
            dose_units_per_take: 1,
            doses_per_day: 2,
            days_supply: 3,
          },
        ]);
      }
      return;
    }

    const allergicPatient = patientList.find((p) =>
      (p.allergies ?? []).some((a) => a.toUpperCase() === "AMOXICILLIN"),
    );
    if (allergicPatient) {
      setSelectedPatientId(allergicPatient.id);
    }
    const aug = drugByCode.get("AUGMENTIN_625");
    setDiagnosisNote("Viêm họng cấp (thử chặn dị ứng)");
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
  };

  const needsResponsibility =
    evalResult !== null && evalResult.safety_report.overall_status !== "SAFE";
  const responsibilityValid =
    !needsResponsibility ||
    (overrideReason.trim().length >= 10 && responsibilityConfirmed);
  const stockSufficient = evalResult?.all_stock_sufficient ?? true;
  const diagnosisValid = diagnosisNote.trim().length >= 3;
  const canSuggestDraft =
    Boolean(selectedPatientId) && diagnosisValid && !suggestingDraft;

  const handleSuggestDraft = async () => {
    if (!canSuggestDraft || !selectedPatient) return;

    setSuggestingDraft(true);
    setAiNotice(null);
    setDispenseResult(null);
    setDispenseError(null);

    try {
      const validDrugsPayload = catalogDrugs
        .filter((d) => d.available_stock > 0)
        .map((d) => ({
          id: d.id,
          available_stock: d.available_stock,
        }));

      const age =
        selectedPatient.birth_year &&
        selectedPatient.birth_year > 1900 &&
        selectedPatient.birth_year <= currentYear
          ? currentYear - selectedPatient.birth_year
          : null;

      const res = await fetch("/api/suggest-prescription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_id: selectedPatient.id,
          diagnosis_note: diagnosisNote.trim(),
          symptom_note: symptomNote.trim(),
          patient_info: {
            age,
            birth_year: selectedPatient.birth_year,
            weight_kg: selectedPatient.weight_kg,
            allergies: selectedPatient.allergies ?? [],
            is_pregnant: selectedPatientNotes.profile.isPregnant,
            is_breastfeeding: selectedPatientNotes.profile.isBreastfeeding,
            has_liver_disease: selectedPatientNotes.profile.hasLiverDisease,
            has_kidney_disease: selectedPatientNotes.profile.hasKidneyDisease,
            chronic_conditions: selectedPatientNotes.profile.chronicConditions,
          },
          available_drugs: validDrugsPayload,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as SuggestDraftApiResponse;
      if (!res.ok || !data.ok || !data.items || data.items.length === 0) {
        setAiNotice(
          data.error ??
            data.message ??
            "Chưa kết nối được trợ lý gợi ý lúc này, bác sĩ vui lòng chọn thuốc thủ công bên dưới.",
        );
        return;
      }

      const validItems = data.items.filter((item) => drugById.has(item.drugId));
      if (validItems.length === 0) {
        setAiNotice(
          "Trợ lý chưa tìm thấy thuốc phù hợp trong danh mục còn hạn hiện tại. Bác sĩ vui lòng chọn thuốc thủ công bên dưới.",
        );
        return;
      }

      setOverrideReason("");
      setResponsibilityConfirmed(false);
      setAiDraftInfo({
        tomTatChoBacSi: data.tomTatChoBacSi ?? "",
        items: validItems.map((item) => ({
          drugId: item.drugId,
          brandName: item.brandName,
          cachDung: item.cachDung,
          lyDo: item.lyDo,
        })),
      });
      setLines(
        validItems.map((item, idx) => ({
          key: `ai-${item.drugId}-${idx}`,
          drug_id: item.drugId,
          dose_units_per_take: item.dose_units_per_take,
          doses_per_day: item.doses_per_day,
          days_supply: item.days_supply,
          morning_noon_evening: {
            sang: item.sang,
            trua: item.trua,
            toi: item.toi,
          },
          usage_note: item.cachDung,
        })),
      );
    } catch {
      setAiNotice(
        "Chưa kết nối được trợ lý gợi ý lúc này, bác sĩ vui lòng chọn thuốc thủ công bên dưới.",
      );
    } finally {
      setSuggestingDraft(false);
    }
  };

  const canDispense =
    isClinicVerified &&
    Boolean(selectedPatientId) &&
    Boolean(selectedDoctorId) &&
    diagnosisValid &&
    lines.length > 0 &&
    !evaluating &&
    !dispensing &&
    Boolean(evalResult) &&
    responsibilityValid &&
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
          doctor_id: selectedDoctorId,
          diagnosis_note: diagnosisNote.trim(),
          valid_until_date: validUntilDate,
          follow_up_date: followUpDate || null,
          items: lines.map((l) => ({
            drug_id: l.drug_id,
            dose_units_per_take: l.dose_units_per_take,
            doses_per_day: l.doses_per_day,
            days_supply: l.days_supply,
          })),
          override_reason: needsResponsibility ? overrideReason.trim() : "",
          responsibility_confirmed: needsResponsibility
            ? responsibilityConfirmed
            : false,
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
        setSymptomNote("");
        setFollowUpDate("");
        setAiDraftInfo(null);
        setAiNotice(null);
        setOverrideReason("");
        setResponsibilityConfirmed(false);
      }
    } catch {
      setDispenseError("Lỗi kết nối máy chủ khi xuất đơn và trừ kho.");
    } finally {
      setDispensing(false);
    }
  };

  const handleIssueDoctorPass = async (
    prescriptionId: string,
    code: string,
  ) => {
    setIssuingPassId(prescriptionId);
    setPassError(null);
    try {
      const res = await fetch(
        `/api/prescriptions/${prescriptionId}/doctor-pass`,
        {
          method: "POST",
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setPassError(data.error ?? "Không thể tạo mã xem đơn tạm (15 phút).");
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
      setPassError("Lỗi mạng khi tạo mã xem đơn tạm (15 phút).");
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
      {/* Tiêu đề & nút thử nhanh */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-surface-highlight px-3 py-1 text-xs font-semibold text-primary">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Kiểm tra an toàn thuốc &amp; ưu tiên lô sắp hết hạn
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
            Kê đơn
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Chọn bác sĩ, bệnh nhân, chẩn đoán và thuốc. Hệ thống tự rà soát dị
            ứng, trùng thuốc, thai kỳ/gan thận và trừ kho lô sắp hết hạn trước.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => applyDemoScenario("PARACETAMOL_OVERDOSE")}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary"
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden />
            Thử quá liều
          </button>
          <button
            type="button"
            onClick={() => applyDemoScenario("WARFARIN_DDI")}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary"
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden />
            Thử thuốc kỵ nhau
          </button>
          <button
            type="button"
            onClick={() => applyDemoScenario("PREGNANCY")}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary"
          >
            <Baby className="h-3.5 w-3.5" aria-hidden />
            Thử mang thai
          </button>
          <button
            type="button"
            onClick={() => applyDemoScenario("ALLERGY")}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary"
          >
            <AlertOctagon className="h-3.5 w-3.5" aria-hidden />
            Thử dị ứng
          </button>
        </div>
      </div>

      {/* Khóa cứng nếu phòng khám chưa xác minh giấy phép */}
      {!isClinicVerified ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-[#fecaca] bg-critical-bg p-4 text-sm text-critical-fg sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div>
              <p className="font-bold">
                Phòng khám đang chờ xác minh giấy phép — Đã khóa xuất đơn thuốc
              </p>
              <p className="mt-0.5 text-xs">
                Vui lòng mở trang Hồ sơ pháp lý &amp; Bác sĩ để hoàn tất xác
                minh giấy phép hoạt động trước khi kê và xuất đơn.
              </p>
            </div>
          </div>
          <Link
            href="/clinic-profile"
            className="shrink-0 rounded-md border border-[#fecaca] bg-bg px-4 py-2 text-xs font-bold text-critical-fg hover:bg-bg-subtle"
          >
            Mở Hồ sơ pháp lý
          </Link>
        </div>
      ) : null}

      {cancelBanner ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[#bbf7d0] bg-safe-bg px-4 py-3 text-sm font-medium text-safe-fg">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            {cancelBanner}
          </span>
          <button
            type="button"
            onClick={() => setCancelBanner(null)}
            className="text-xs font-bold underline"
          >
            Đóng
          </button>
        </div>
      ) : null}

      {issuedPass ? (
        <div className="card border-border-accent bg-surface-highlight p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-primary">
                <KeyRound className="h-5 w-5" aria-hidden />
                <h2 className="text-base font-bold">
                  Đã cấp mã xem đơn tạm (15 phút) — Đơn {issuedPass.code}
                </h2>
              </div>
              <p className="mt-1 text-sm text-ink-muted">
                Mã số 4 chữ số chỉ hiện một lần và tự hết hạn lúc{" "}
                <strong className="text-ink">
                  {formatDateTimeVi(issuedPass.expires_at)}
                </strong>
                .
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-md border border-border-accent bg-bg px-4 py-2 text-center">
                <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Mã mở đơn 4 số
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
                Mở trang xem đơn tạm
                <ExternalLink className="h-4 w-4" aria-hidden />
              </Link>
              <button
                type="button"
                onClick={() => setIssuedPass(null)}
                className="rounded-md border border-border bg-bg px-3 py-2 text-sm font-medium text-ink-muted hover:text-ink"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {passError ? (
        <div className="rounded-md border border-[#fecaca] bg-critical-bg px-4 py-3 text-sm font-medium text-critical-fg">
          {passError}
        </div>
      ) : null}

      {dispenseResult ? (
        <div className="card border-[#bbf7d0] bg-safe-bg/60 p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-safe-fg">
                <PackageCheck className="h-5 w-5" aria-hidden />
                <h2 className="text-base font-bold">
                  Xuất đơn &amp; trừ kho thành công —{" "}
                  <span className="font-mono">
                    {dispenseResult.prescription.code}
                  </span>
                </h2>
              </div>
              <p className="text-sm text-ink">
                Tổng tiền:{" "}
                <strong>
                  {formatVnd(dispenseResult.prescription.total_amount)}
                </strong>{" "}
                · Lời dặn:{" "}
                <span className="badge border border-border bg-bg text-ink-muted">
                  {dispenseResult.counseling_source === "gemini"
                    ? "Đã soạn bằng trợ lý tự động"
                    : "Dùng mẫu hướng dẫn chuẩn"}
                </span>
              </p>

              {dispenseResult.allocations.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {dispenseResult.allocations.map((alloc) => (
                    <div
                      key={alloc.drug_id}
                      className="rounded-md border border-border bg-bg px-3 py-2 text-xs"
                    >
                      <p className="font-semibold text-ink">
                        {alloc.brand_name}
                      </p>
                      <div className="mt-1 space-y-0.5 font-mono text-[11px] text-ink-muted">
                        {(alloc.batches ?? []).map((b) => (
                          <p key={b.batch_id}>
                            Lô {b.batch_number} · HSD{" "}
                            {formatDateVi(b.expiry_date)} · Xuất{" "}
                            <strong className="text-primary">
                              {b.quantity_taken ?? b.quantity ?? 0}
                            </strong>
                          </p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              {dispenseResult.prescription.share_token ? (
                <>
                  <Link
                    href={`/p/${dispenseResult.prescription.share_token}`}
                    target="_blank"
                    className="btn-primary text-sm"
                  >
                    Mở sổ thuốc
                    <ExternalLink className="h-4 w-4" aria-hidden />
                  </Link>
                  <Link
                    href={`/p/${dispenseResult.prescription.share_token}?print=1`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3.5 py-2 text-sm font-semibold text-ink hover:bg-bg-subtle"
                  >
                    <Printer className="h-4 w-4" aria-hidden />
                    In đơn thuốc
                  </Link>
                </>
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
                className="inline-flex items-center gap-1.5 rounded-md border border-border-accent bg-bg px-3.5 py-2 text-sm font-semibold text-primary hover:bg-surface-highlight"
              >
                <KeyRound className="h-4 w-4" aria-hidden />
                Mã xem đơn tạm (15 phút)
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Khung làm việc 2 cột */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Cột trái */}
        <div className="space-y-5 lg:col-span-7">
          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-primary" aria-hidden />
                <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                  1. Bác sĩ, bệnh nhân &amp; chẩn đoán
                </h2>
              </div>
              <Link
                href="/dashboard/patients"
                className="text-xs font-semibold text-primary hover:underline"
              >
                Quản lý bệnh nhân →
              </Link>
            </div>

            <div className="mt-4 space-y-4">
              {/* Chọn bác sĩ kê đơn */}
              <div>
                <label
                  htmlFor="doctor-select"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Bác sĩ trực tiếp kê đơn <span className="text-critical-fg">*</span>
                </label>
                <select
                  id="doctor-select"
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink focus:border-primary"
                >
                  {activeDoctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.full_name} — {doc.specialty} (GPHN:{" "}
                      {doc.license_number})
                    </option>
                  ))}
                </select>
              </div>

              {/* Chọn bệnh nhân (Ô tìm kiếm thông minh + Thêm nhanh) */}
              <div>
                <label
                  htmlFor="patient-combobox-input"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Tìm &amp; chọn bệnh nhân{" "}
                  <span className="text-critical-fg">*</span>
                </label>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <PatientSearchCombobox
                      patients={patientList}
                      selectedPatientId={selectedPatientId}
                      currentYear={currentYear}
                      onSelect={(pid) => {
                        setSelectedPatientId(pid);
                        setAiDraftInfo(null);
                        setAiNotice(null);
                        setQuickPatientBanner(null);
                      }}
                      onOpenQuickCreate={(kw) =>
                        setQuickPatientModal({
                          open: true,
                          keyword: kw ?? "",
                        })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setQuickPatientModal({ open: true, keyword: "" })
                    }
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-border-accent bg-surface-highlight px-3.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-accent"
                  >
                    <UserPlus className="h-4 w-4" aria-hidden />
                    + Bệnh nhân mới
                  </button>
                </div>

                {quickPatientBanner ? (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-[#bbf7d0] bg-safe-bg px-3 py-1.5 text-xs font-semibold text-safe-fg">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                    {quickPatientBanner}
                  </p>
                ) : null}
              </div>

              {/* Thẻ cảnh báo đặc biệt của bệnh nhân đang chọn */}
              {selectedPatient ? (
                <div className="rounded-md border border-border bg-surface-highlight/50 p-3.5 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-ink">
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
                        <span className="badge badge-safe">Không dị ứng</span>
                      )}
                    </div>
                  </div>

                  <div className="mt-2">
                    <PatientSpecialBadges
                      notes={selectedPatient.notes}
                      birthYear={selectedPatient.birth_year}
                      weightKg={selectedPatient.weight_kg}
                      currentYear={currentYear}
                    />
                  </div>

                  {selectedPatientNotes.cleanNotes ? (
                    <p className="mt-2 border-t border-border pt-2 text-xs text-ink-muted">
                      Ghi chú: {selectedPatientNotes.cleanNotes}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Chẩn đoán bệnh (bắt buộc) */}
              <div>
                <label
                  htmlFor="diagnosis-note"
                  className="block text-xs font-semibold text-ink-muted"
                >
                  Chẩn đoán bệnh <span className="text-critical-fg">*</span>
                </label>
                <input
                  id="diagnosis-note"
                  type="text"
                  required
                  value={diagnosisNote}
                  onChange={(e) => setDiagnosisNote(e.target.value)}
                  placeholder="VD: Viêm họng cấp, sốt nhẹ / Tăng huyết áp..."
                  className="mt-1.5 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70"
                />
                {!diagnosisValid && lines.length > 0 ? (
                  <p className="mt-1 text-xs font-medium text-critical-fg">
                    Vui lòng nhập chẩn đoán bệnh trước khi xuất đơn thuốc.
                  </p>
                ) : null}
              </div>

              {/* Triệu chứng / ghi chú lâm sàng (tùy chọn) & Nút gợi ý đơn nháp */}
              <div className="rounded-lg border border-border-accent/80 bg-surface-highlight/60 p-3.5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="symptom-note"
                      className="block text-xs font-semibold text-ink-muted"
                    >
                      Triệu chứng / ghi chú thêm (tùy chọn)
                    </label>
                    <input
                      id="symptom-note"
                      type="text"
                      value={symptomNote}
                      onChange={(e) => setSymptomNote(e.target.value)}
                      placeholder="VD: sốt 38.5°C, đau rát họng 2 ngày, ăn uống kém..."
                      className="mt-1.5 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!canSuggestDraft}
                    onClick={handleSuggestDraft}
                    className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border px-4 py-2 text-sm font-semibold transition-colors ${
                      canSuggestDraft
                        ? "border-primary bg-surface-highlight text-primary shadow-xs hover:bg-accent"
                        : "cursor-not-allowed border-border bg-bg-subtle text-ink-muted"
                    }`}
                  >
                    {suggestingDraft ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        Đang đối chiếu hồ sơ bệnh nhân và kho thuốc...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" aria-hidden />
                        Gợi ý đơn nháp (AI)
                      </>
                    )}
                  </button>
                </div>

                {!selectedPatientId || !diagnosisValid ? (
                  <p className="mt-1.5 text-[11px] font-medium text-ink-muted">
                    Nhập chẩn đoán bệnh trước để nhận gợi ý.
                  </p>
                ) : null}

                {aiNotice ? (
                  <p
                    role="status"
                    className="mt-2.5 rounded-md border border-[#fde68a] bg-warning-bg px-3 py-2 text-xs font-medium text-warning-fg"
                  >
                    {aiNotice}
                  </p>
                ) : null}
              </div>

              {/* Hạn giá trị đơn & Ngày hẹn tái khám */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="valid-until-date"
                    className="block text-xs font-semibold text-ink-muted"
                  >
                    Hạn giá trị mua đơn (mặc định +5 ngày)
                  </label>
                  <input
                    id="valid-until-date"
                    type="date"
                    value={validUntilDate}
                    onChange={(e) => setValidUntilDate(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="follow-up-date"
                    className="block text-xs font-semibold text-ink-muted"
                  >
                    Ngày hẹn tái khám (tùy chọn)
                  </label>
                  <input
                    id="follow-up-date"
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm text-ink"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Trợ lý Hỗ trợ Lâm sàng: CDSS / Tóm tắt bệnh sử / Triage / Phát hiện trùng Xét nghiệm */}
          {selectedPatient ? (
            <CdssTriagePanel
              key={selectedPatient.id}
              patientId={selectedPatient.id}
              patientName={selectedPatient.full_name}
              diagnosisNote={diagnosisNote}
              symptomNote={symptomNote}
              doctorName={
                activeDoctors.find((d) => d.id === selectedDoctorId)
                  ?.full_name ?? "Bác sĩ kê đơn"
              }
              doctorLicense={
                activeDoctors.find((d) => d.id === selectedDoctorId)
                  ?.license_number ?? ""
              }
            />
          ) : null}

          {/* Danh mục thuốc */}
          <div className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Pill className="h-4 w-4 text-primary" aria-hidden />
                <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                  2. Danh sách thuốc trong đơn
                </h2>
              </div>
              <div className="flex items-center gap-3">
                {lines.length > 0 ? (
                  <span className="text-xs font-medium text-ink-muted">
                    {lines.length} thuốc · tự do chỉnh sửa bên dưới
                  </span>
                ) : null}
                <Link
                  href="/dashboard/drugs"
                  target="_blank"
                  className="inline-flex items-center gap-1 rounded-md border border-border-accent bg-surface-highlight px-2.5 py-1 text-xs font-semibold text-primary-accessible hover:bg-accent"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden />
                  Tra cứu thuốc
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </Link>
              </div>
            </div>

            {aiDraftInfo ? (
              <AiDraftBanner
                tomTatChoBacSi={aiDraftInfo.tomTatChoBacSi}
                items={aiDraftInfo.items}
                onDismiss={() => setAiDraftInfo(null)}
              />
            ) : null}

            {/* Tìm nhanh thuốc theo tên hoặc hoạt chất */}
            <div className="mt-4 space-y-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden
                />
                <input
                  type="search"
                  value={drugFilterQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDrugFilterQuery(val);
                    const norm = (s: string) =>
                      s
                        .normalize("NFD")
                        .replace(/[\u0300-\u036f]/g, "")
                        .replace(/đ/g, "d")
                        .replace(/Đ/g, "D")
                        .toLowerCase()
                        .trim();
                    const q = norm(val);
                    if (q) {
                      const first = catalogDrugs.find(
                        (d) =>
                          norm(d.brand_name).includes(q) ||
                          norm(d.code).includes(q) ||
                          d.ingredients.some(
                            (i) =>
                              norm(i.name).includes(q) ||
                              norm(i.code).includes(q),
                          ),
                      );
                      if (first) setDrugPickerId(first.id);
                    }
                  }}
                  placeholder={`Tìm nhanh trong ${catalogDrugs.length} thuốc theo tên hoặc hoạt chất (VD: Paracetamol, Cefuroxime)...`}
                  className="w-full rounded-md border border-border bg-bg-subtle py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted/70 focus:border-primary focus:bg-bg focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  aria-label="Chọn thuốc thêm vào đơn"
                  value={drugPickerId}
                  onChange={(e) => setDrugPickerId(e.target.value)}
                  className="flex-1 rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink"
                >
                  {filteredCatalogDrugs.length === 0 ? (
                    <option value="">Không có thuốc khớp từ khóa</option>
                  ) : (
                    filteredCatalogDrugs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.brand_name} — Còn hạn: {d.available_stock} {d.unit} (
                        {formatVnd(d.unit_price)})
                      </option>
                    ))
                  )}
                </select>
                {selectedPickerDrug ? (
                  <Link
                    href={`/dashboard/drugs/${encodeURIComponent(selectedPickerDrug.code)}`}
                    target="_blank"
                    className="btn-outline shrink-0 px-3 py-2 text-xs"
                    title="Mở chi tiết thuốc ở tab mới"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden />
                    Chi tiết
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleAddDrug()}
                  disabled={!selectedPickerDrug}
                  className="btn-primary shrink-0 text-sm"
                >
                  <Plus className="h-4 w-4" aria-hidden />
                  Thêm thuốc
                </button>
              </div>

              {/* Khung xem trước hình ảnh thực tế đồng bộ theo đúng loại thuốc đang chọn */}
              {selectedPickerDrug ? (
                (() => {
                  const pickerVisual = resolveDrugVisual(selectedPickerDrug);
                  return (
                    <div className="flex items-center gap-3 rounded-lg border border-border-accent bg-surface-highlight/70 p-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={pickerVisual.imageSrc}
                        alt={`${selectedPickerDrug.brand_name} — ${pickerVisual.imageAlt}`}
                        className="h-14 w-20 shrink-0 rounded-md border border-border bg-white object-cover"
                      />
                      <div className="min-w-0 flex-1 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-ink">
                            {selectedPickerDrug.brand_name}
                          </span>
                          <span className="rounded border border-border-accent bg-white px-1.5 py-0.5 text-[10px] font-semibold text-primary-accessible">
                            {pickerVisual.variantLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                          Dạng: {selectedPickerDrug.dosage_form ?? pickerVisual.categoryLabel} ·{" "}
                          {pickerVisual.usageHint}
                        </p>
                      </div>
                    </div>
                  );
                })()
              ) : null}
            </div>

            {lines.length === 0 ? (
              <div className="mt-4 rounded-md border border-dashed border-border bg-bg-subtle p-8 text-center">
                <Pill className="mx-auto h-7 w-7 text-ink-muted/60" aria-hidden />
                <p className="mt-2 text-sm font-medium text-ink">
                  Chưa có thuốc nào trong đơn
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Chọn thuốc phía trên hoặc bấm 1 nút <strong>Thử nhanh</strong>{" "}
                  ở góc trên phải để kiểm tra các tình huống an toàn.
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
                  const isInsufficient = stockInfo
                    ? !stockInfo.sufficient
                    : qty > drug.available_stock;
                  const lineVisual = resolveDrugVisual(drug);

                  return (
                    <div
                      key={line.key}
                      className={`rounded-md border p-3.5 ${
                        isInsufficient
                          ? "border-[#fecaca] bg-critical-bg/35"
                          : "border-border bg-bg-subtle/60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={lineVisual.imageSrc}
                            alt={`${drug.brand_name} — ${lineVisual.imageAlt}`}
                            className="h-14 w-20 shrink-0 rounded-md border border-border bg-white object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold text-ink">
                                {drug.brand_name}
                              </p>
                              <span className="rounded border border-border bg-white px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                {lineVisual.variantLabel}
                              </span>
                              <Link
                                href={`/dashboard/drugs/${encodeURIComponent(drug.code)}`}
                                target="_blank"
                                className="inline-flex items-center gap-1 rounded border border-border-accent bg-surface-highlight px-1.5 py-0.5 text-[11px] font-semibold text-primary-accessible hover:bg-accent"
                              >
                                <BookOpen className="h-3 w-3" aria-hidden />
                                Chi tiết
                              </Link>
                            </div>
                            <p className="mt-0.5 text-xs text-ink-muted">
                              Hoạt chất:{" "}
                              {drug.ingredients.length > 0
                                ? drug.ingredients
                                    .map((i) => `${i.name} ${i.amount_mg}mg`)
                                    .join(" + ")
                                : "Chưa khai báo"}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="rounded border border-border-accent bg-surface-highlight px-2 py-0.5 font-semibold text-primary">
                                {formatSchedulePills(
                                  line.dose_units_per_take,
                                  line.doses_per_day,
                                  line.morning_noon_evening,
                                )}
                              </span>
                              {line.usage_note ? (
                                <span className="rounded border border-border bg-white px-2 py-0.5 font-medium text-ink-muted">
                                  {line.usage_note}
                                </span>
                              ) : (
                                <span className="rounded border border-border bg-white px-2 py-0.5 font-medium text-ink-muted">
                                  {lineVisual.usageHint}
                                </span>
                              )}
                            </div>
                          </div>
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
                          Còn hạn trong kho:{" "}
                          <strong>
                            {stockInfo?.available_valid_stock ??
                              drug.available_stock}
                          </strong>{" "}
                          {drug.unit}
                          {drug.expired_stock > 0
                            ? ` (Đã khóa ${drug.expired_stock} ${drug.unit} quá hạn)`
                            : ""}
                        </span>
                        {isInsufficient ? (
                          <span className="badge badge-critical">
                            Đã chặn · Thiếu hàng
                          </span>
                        ) : (
                          <span className="badge badge-safe">
                            An toàn · Đủ hàng
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={generateAiCounseling}
                  onChange={(e) => setGenerateAiCounseling(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
                Tự động soạn lời dặn dễ hiểu cho người bệnh
              </label>

              <div className="text-right">
                <span className="text-xs text-ink-muted">
                  Tổng tiền dự kiến:{" "}
                </span>
                <span className="stat-num font-mono text-lg font-bold text-primary">
                  {formatVnd(totalAmountDisplay)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Cột phải */}
        <div className="lg:col-span-5">
          <SafetyMonitorPanel
            evaluating={evaluating}
            evalError={evalError}
            safetyReport={evalResult?.safety_report ?? null}
            schedulePlan={evalResult?.schedule_plan ?? []}
            isClinicVerified={isClinicVerified}
            overrideReason={overrideReason}
            responsibilityConfirmed={responsibilityConfirmed}
            dispensing={dispensing}
            dispenseError={dispenseError}
            stockSufficient={stockSufficient}
            canDispense={canDispense}
            onChangeOverrideReason={setOverrideReason}
            onChangeResponsibility={setResponsibilityConfirmed}
            onDispense={handleDispense}
          />
        </div>
      </div>

      {/* Bảng lịch sử đơn thuốc */}
      <PrescriptionHistoryTable
        prescriptions={recentPrescriptions}
        issuingPassId={issuingPassId}
        onIssueDoctorPass={handleIssueDoctorPass}
        onCancelled={(updated, summary) => {
          setRecentPrescriptions((prev) =>
            prev.map((rx) =>
              rx.id === updated.id
                ? { ...rx, ...updated, reminder_granted: false }
                : rx,
            ),
          );
          setCancelBanner(summary);
        }}
        onUpdated={(updated, summary) => {
          setRecentPrescriptions((prev) =>
            prev.map((rx) =>
              rx.id === updated.id ? { ...rx, ...updated } : rx,
            ),
          );
          setCancelBanner(summary);
        }}
      />

      {quickPatientModal.open ? (
        <QuickPatientModal
          initialKeyword={quickPatientModal.keyword}
          currentYear={currentYear}
          onClose={() => setQuickPatientModal({ open: false, keyword: "" })}
          onCreated={(created) => {
            setPatientList((prev) => deduplicatePatients([created, ...prev]));
            setSelectedPatientId(created.id);
            setAiDraftInfo(null);
            setAiNotice(null);
            setQuickPatientModal({ open: false, keyword: "" });
            setQuickPatientBanner(
              `Đã lưu hồ sơ "${created.full_name}" và chọn sẵn để kê đơn.`,
            );
          }}
        />
      ) : null}
    </div>
  );
}
