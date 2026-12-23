"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Camera,
  ChevronDown,
  HelpCircle,
  Info,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import {
  OUTSIDE_BADGE_LABELS,
  OUTSIDE_FILTER_LABELS,
  classifyCatalogDrugForOutsideCheck,
  classifyUnmatchedOutsideText,
  evaluateCatalogForOutsideSearch,
  type OutsideDrugClassification,
  type OutsideFilterTab,
  type OutsideSafetyBadgeCode,
} from "@/lib/clinical/outside-drug-classifier";
import type {
  SafetyEngineItem,
  SafetyReport,
} from "@/lib/clinical/safety-engine";
import type {
  ActiveIngredient,
  Drug,
  DrugIngredient,
  IngredientInteraction,
  Patient,
} from "@/lib/types";

interface OutsideDrugRow {
  id: string;
  detected_name: string;
  matched_drug_id: string | null;
  dose_units_per_take: number;
  doses_per_day: number;
}

interface ActivePrescriptionOption {
  id: string;
  code: string;
  patient_id: string;
  diagnosis_note: string | null;
}

interface OutsideMedicineCheckerProps {
  mode: "CLINIC" | "PILLBOX";
  shareToken?: string;
  catalogDrugs: Drug[];
  ingredients?: ActiveIngredient[];
  drugIngredients?: DrugIngredient[];
  interactions?: IngredientInteraction[];
  patients?: Patient[];
  prescriptions?: ActivePrescriptionOption[];
  prescriptionItemsByRxId?: Record<string, SafetyEngineItem[]>;
  fixedPatient?: Patient | null;
  fixedPrescriptionItems?: SafetyEngineItem[];
  currentYear?: number;
  compact?: boolean;
}

const FILTER_TABS: OutsideFilterTab[] = [
  "ALL",
  "DANGER",
  "CAUTION",
  "NO_WARNING",
  "UNVERIFIABLE",
];

function badgeStyleClasses(code: OutsideSafetyBadgeCode): string {
  switch (code) {
    case "DANGER":
      return "border-[#fecaca] bg-critical-bg text-critical-fg";
    case "CAUTION":
      return "border-[#fde68a] bg-warning-bg text-warning-fg";
    case "NO_WARNING":
      return "border-border-accent bg-surface-highlight text-primary-accessible";
    case "UNVERIFIABLE":
    default:
      return "border-border-strong bg-bg-subtle text-ink-muted";
  }
}

function filterChipClasses(tab: OutsideFilterTab, active: boolean): string {
  if (!active) {
    return "border-border bg-bg text-ink-muted hover:bg-bg-subtle hover:text-ink";
  }
  switch (tab) {
    case "DANGER":
      return "border-[#fca5a5] bg-critical-bg text-critical-fg";
    case "CAUTION":
      return "border-[#fcd34d] bg-warning-bg text-warning-fg";
    case "NO_WARNING":
      return "border-primary-accessible bg-surface-highlight text-primary-accessible";
    case "UNVERIFIABLE":
      return "border-border-strong bg-slate-100 text-ink";
    case "ALL":
    default:
      return "border-primary-accessible bg-primary-accessible text-white";
  }
}

function BadgeIcon({
  code,
  className = "h-3.5 w-3.5 shrink-0",
}: {
  code: OutsideSafetyBadgeCode;
  className?: string;
}) {
  switch (code) {
    case "DANGER":
      return <AlertOctagon className={className} aria-hidden />;
    case "CAUTION":
      return <AlertTriangle className={className} aria-hidden />;
    case "NO_WARNING":
      return <Info className={className} aria-hidden />;
    case "UNVERIFIABLE":
    default:
      return <HelpCircle className={className} aria-hidden />;
  }
}

function SafetyBadge({ code }: { code: OutsideSafetyBadgeCode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${badgeStyleClasses(code)}`}
    >
      <BadgeIcon code={code} className="h-3 w-3 shrink-0" />
      {OUTSIDE_BADGE_LABELS[code]}
    </span>
  );
}

export function OutsideMedicineChecker({
  mode,
  shareToken,
  catalogDrugs,
  ingredients = [],
  drugIngredients = [],
  interactions = [],
  patients = [],
  prescriptions = [],
  prescriptionItemsByRxId = {},
  fixedPatient = null,
  fixedPrescriptionItems = [],
  currentYear,
  compact = false,
}: OutsideMedicineCheckerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const comboboxContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const [selectedPatientId, setSelectedPatientId] = useState(
    patients[0]?.id ?? "",
  );
  const [selectedPrescriptionId, setSelectedPrescriptionId] = useState(() => {
    const firstPatientId = patients[0]?.id;
    const match = prescriptions.find((p) => p.patient_id === firstPatientId);
    return match?.id ?? "";
  });

  const [outsideList, setOutsideList] = useState<OutsideDrugRow[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<OutsideFilterTab>("ALL");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);

  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    safety_report: SafetyReport;
    check_status: "CRITICAL" | "WARNING" | "INCOMPLETE" | "SAFE";
    unmatched_names: string[];
    checked_existing_count: number;
    checked_outside_count: number;
  } | null>(null);

  // Đóng danh sách gợi ý khi bấm ra ngoài
  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (
        comboboxContainerRef.current &&
        !comboboxContainerRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
        setActiveOptionIndex(-1);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  const drugById = useMemo(
    () => new Map<string, Drug>(catalogDrugs.map((d) => [d.id, d])),
    [catalogDrugs],
  );

  const selectedPatient = useMemo<Patient | null>(() => {
    if (mode === "PILLBOX") return fixedPatient;
    if (!selectedPatientId) return null;
    return patients.find((p) => p.id === selectedPatientId) ?? null;
  }, [mode, fixedPatient, patients, selectedPatientId]);

  const patientPrescriptions = useMemo(
    () => prescriptions.filter((p) => p.patient_id === selectedPatientId),
    [prescriptions, selectedPatientId],
  );

  const existingPrescriptionItems = useMemo<SafetyEngineItem[]>(() => {
    if (mode === "PILLBOX") return fixedPrescriptionItems;
    if (!selectedPrescriptionId) return [];
    return prescriptionItemsByRxId[selectedPrescriptionId] ?? [];
  }, [
    mode,
    fixedPrescriptionItems,
    selectedPrescriptionId,
    prescriptionItemsByRxId,
  ]);

  const addedOutsideEngineItems = useMemo<SafetyEngineItem[]>(
    () =>
      outsideList
        .filter(
          (row): row is OutsideDrugRow & { matched_drug_id: string } =>
            Boolean(row.matched_drug_id) && drugById.has(row.matched_drug_id!),
        )
        .map((row) => ({
          drug_id: row.matched_drug_id,
          dose_units_per_take: Number(row.dose_units_per_take) || 1,
          doses_per_day: Number(row.doses_per_day) || 2,
          days_supply: 3,
        })),
    [outsideList, drugById],
  );

  const catalogSearch = useMemo(
    () =>
      evaluateCatalogForOutsideSearch({
        catalogDrugs,
        ingredients,
        drugIngredients,
        interactions,
        patient: selectedPatient,
        existingPrescriptionItems,
        addedOutsideItems: addedOutsideEngineItems,
        query: searchQuery,
        filterTab: activeFilter,
        currentYear,
      }),
    [
      catalogDrugs,
      ingredients,
      drugIngredients,
      interactions,
      selectedPatient,
      existingPrescriptionItems,
      addedOutsideEngineItems,
      searchQuery,
      activeFilter,
      currentYear,
    ],
  );

  const trimmedQuery = searchQuery.trim();
  const showAddUnmatchedOption =
    trimmedQuery.length > 0 &&
    (activeFilter === "ALL" || activeFilter === "UNVERIFIABLE");

  const totalOptionsCount =
    catalogSearch.filtered.length + (showAddUnmatchedOption ? 1 : 0);

  // Đánh giá trực tiếp từng dòng thuốc đã thêm (loại chính nó ra khỏi nền để không tự trùng với bản thân)
  const outsideRowEvaluations = useMemo(() => {
    const map = new Map<string, OutsideDrugClassification>();
    for (const row of outsideList) {
      if (!row.matched_drug_id) {
        map.set(row.id, classifyUnmatchedOutsideText(row.detected_name));
        continue;
      }
      const drug = drugById.get(row.matched_drug_id);
      if (!drug) {
        map.set(row.id, classifyUnmatchedOutsideText(row.detected_name));
        continue;
      }
      const otherAddedItems: SafetyEngineItem[] = outsideList
        .filter(
          (other) =>
            other.id !== row.id &&
            other.matched_drug_id &&
            drugById.has(other.matched_drug_id),
        )
        .map((other) => ({
          drug_id: other.matched_drug_id!,
          dose_units_per_take: Number(other.dose_units_per_take) || 1,
          doses_per_day: Number(other.doses_per_day) || 2,
          days_supply: 3,
        }));

      map.set(
        row.id,
        classifyCatalogDrugForOutsideCheck({
          drug,
          patient: selectedPatient,
          existingPrescriptionItems,
          addedOutsideItems: otherAddedItems,
          drugs: catalogDrugs,
          ingredients,
          drugIngredients,
          interactions,
          currentYear,
          candidateDoseOverride: {
            dose_units_per_take: Number(row.dose_units_per_take) || 1,
            doses_per_day: Number(row.doses_per_day) || 2,
          },
        }),
      );
    }
    return map;
  }, [
    outsideList,
    drugById,
    selectedPatient,
    existingPrescriptionItems,
    catalogDrugs,
    ingredients,
    drugIngredients,
    interactions,
    currentYear,
  ]);

  const clearStaleResult = () => {
    setResult(null);
    setCheckError(null);
  };

  const addCatalogDrug = (drug: Drug) => {
    clearStaleResult();
    setOutsideList((prev) => [
      ...prev,
      {
        id: `pick-${drug.id}-${Date.now()}-${prev.length}`,
        detected_name: drug.brand_name,
        matched_drug_id: drug.id,
        dose_units_per_take: 1,
        doses_per_day: Math.min(
          4,
          Math.max(1, Number(drug.default_doses_per_day) || 2),
        ),
      },
    ]);
    setSearchQuery("");
    setIsDropdownOpen(false);
    setActiveOptionIndex(-1);
  };

  const addUnmatchedDrug = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    clearStaleResult();
    setOutsideList((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}-${prev.length}`,
        detected_name: clean,
        matched_drug_id: null,
        dose_units_per_take: 1,
        doses_per_day: 2,
      },
    ]);
    setSearchQuery("");
    setIsDropdownOpen(false);
    setActiveOptionIndex(-1);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setIsDropdownOpen(false);
      setActiveOptionIndex(-1);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isDropdownOpen) {
        setIsDropdownOpen(true);
        setActiveOptionIndex(totalOptionsCount > 0 ? 0 : -1);
      } else if (totalOptionsCount > 0) {
        setActiveOptionIndex((prev) => (prev + 1) % totalOptionsCount);
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isDropdownOpen) {
        setIsDropdownOpen(true);
        setActiveOptionIndex(
          totalOptionsCount > 0 ? totalOptionsCount - 1 : -1,
        );
      } else if (totalOptionsCount > 0) {
        setActiveOptionIndex(
          (prev) => (prev - 1 + totalOptionsCount) % totalOptionsCount,
        );
      }
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (!isDropdownOpen) {
        setIsDropdownOpen(true);
        return;
      }
      if (
        activeOptionIndex >= 0 &&
        activeOptionIndex < catalogSearch.filtered.length
      ) {
        addCatalogDrug(catalogSearch.filtered[activeOptionIndex].drug);
        return;
      }
      if (
        showAddUnmatchedOption &&
        activeOptionIndex === catalogSearch.filtered.length
      ) {
        addUnmatchedDrug(trimmedQuery);
        return;
      }
      if (catalogSearch.filtered.length > 0) {
        addCatalogDrug(catalogSearch.filtered[0].drug);
      } else if (showAddUnmatchedOption) {
        addUnmatchedDrug(trimmedQuery);
      }
    }
  };

  const handleImageSelected = async (file: File | undefined) => {
    if (!file) return;
    setScanning(true);
    setScanMessage(null);
    clearStaleResult();

    try {
      const formData = new FormData();
      formData.append("image", file);
      const res = await fetch("/api/scan-medicine", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        readable?: boolean;
        message?: string;
        medicines?: Array<{
          id: string;
          detected_name: string;
          matched_drug_id: string | null;
          dose_units_per_take: number;
          doses_per_day: number;
        }>;
      };

      setScanMessage(
        data.message ??
          "Chưa đọc rõ chữ trên ảnh, bạn có thể tìm hoặc gõ nhanh tên thuốc ở ô bên phải.",
      );

      if (data.medicines && data.medicines.length > 0) {
        setOutsideList((prev) => [
          ...prev,
          ...data.medicines!.map((m) => ({
            id: m.id,
            detected_name: m.detected_name,
            matched_drug_id: m.matched_drug_id,
            dose_units_per_take: m.dose_units_per_take || 1,
            doses_per_day: m.doses_per_day || 2,
          })),
        ]);
      }
    } catch {
      setScanMessage(
        "Chưa đọc rõ chữ trên ảnh, bạn có thể tìm hoặc gõ nhanh tên thuốc ở ô bên phải.",
      );
    } finally {
      setScanning(false);
    }
  };

  const applySampleCase = (sample: "COLD_FEVER" | "JOINT_PAIN") => {
    clearStaleResult();
    if (sample === "COLD_FEVER") {
      const para = catalogDrugs.find((d) => d.code === "PANADOL_EXTRA");
      const decolgen = catalogDrugs.find((d) => d.code === "DECOLGEN_FORTE");
      setScanMessage(
        "Đã nạp mẫu 1: Vỉ thuốc cảm hạ sốt mua ngoài (dùng thử phát hiện trùng hoạt chất / quá liều).",
      );
      setOutsideList([
        {
          id: `sample-cold-1-${Date.now()}`,
          detected_name: "Panadol Extra (Đỏ)",
          matched_drug_id: para?.id ?? null,
          dose_units_per_take: 2,
          doses_per_day: 3,
        },
        {
          id: `sample-cold-2-${Date.now()}`,
          detected_name: "Decolgen Forte",
          matched_drug_id: decolgen?.id ?? null,
          dose_units_per_take: 1,
          doses_per_day: 3,
        },
      ]);
      return;
    }

    const brufen = catalogDrugs.find((d) => d.code === "BRUFEN_400");
    setScanMessage(
      "Đã nạp mẫu 2: Thuốc giảm đau khớp mua ngoài (dùng thử phát hiện kỵ thuốc / chống chỉ định).",
    );
    setOutsideList([
      {
        id: `sample-pain-1-${Date.now()}`,
        detected_name: "Brufen 400mg (Ibuprofen)",
        matched_drug_id: brufen?.id ?? null,
        dose_units_per_take: 1,
        doses_per_day: 3,
      },
    ]);
  };

  const handleRunCheck = async () => {
    if (mode === "CLINIC" && !selectedPatientId) {
      setCheckError(
        "Chưa chọn bệnh nhân — vui lòng chọn bệnh nhân trước khi đối chiếu chi tiết.",
      );
      return;
    }
    if (outsideList.length === 0) {
      setCheckError(
        "Vui lòng thêm ít nhất 1 thuốc mua ngoài trước khi đối chiếu.",
      );
      return;
    }
    setChecking(true);
    setCheckError(null);
    setResult(null);

    try {
      const res = await fetch("/api/outside-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          share_token: mode === "PILLBOX" ? shareToken : undefined,
          patient_id: mode === "CLINIC" ? selectedPatientId : undefined,
          prescription_id:
            mode === "CLINIC" && selectedPrescriptionId
              ? selectedPrescriptionId
              : undefined,
          outside_items: outsideList.map((item) => ({
            drug_id: item.matched_drug_id,
            detected_name: item.detected_name,
            dose_units_per_take: item.dose_units_per_take,
            doses_per_day: item.doses_per_day,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCheckError(data.error ?? "Chưa thể đối chiếu lúc này.");
      } else {
        const safetyReport = data.safety_report as SafetyReport;
        const unmatchedNames = (data.unmatched_names ?? []) as string[];
        const checkedOutsideCount = Number(data.checked_outside_count ?? 0);
        const incomplete =
          unmatchedNames.length > 0 || checkedOutsideCount === 0;
        const rawStatus = data.check_status as
          | "CRITICAL"
          | "WARNING"
          | "INCOMPLETE"
          | "SAFE"
          | undefined;
        let resolvedStatus: "CRITICAL" | "WARNING" | "INCOMPLETE" | "SAFE" =
          rawStatus === "CRITICAL" ||
          rawStatus === "WARNING" ||
          rawStatus === "INCOMPLETE" ||
          rawStatus === "SAFE"
            ? rawStatus
            : safetyReport.overall_status === "CRITICAL"
              ? "CRITICAL"
              : safetyReport.overall_status === "WARNING"
                ? "WARNING"
                : incomplete
                  ? "INCOMPLETE"
                  : "SAFE";
        if (resolvedStatus === "SAFE" && incomplete) {
          resolvedStatus = "INCOMPLETE";
        }
        setResult({
          safety_report: safetyReport,
          check_status: resolvedStatus,
          unmatched_names: unmatchedNames,
          checked_existing_count: Number(data.checked_existing_count ?? 0),
          checked_outside_count: checkedOutsideCount,
        });
      }
    } catch {
      setCheckError("Lỗi kết nối khi kiểm tra thuốc mua ngoài.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-4">
      <div
        className={`grid gap-4 ${compact ? "grid-cols-1" : "lg:grid-cols-12"}`}
      >
        {/* Bước 1: Chụp hoặc chọn ảnh */}
        <div
          className={`card space-y-3 p-5 ${compact ? "" : "lg:col-span-5"}`}
        >
          <p className="text-xs font-bold uppercase tracking-wide text-primary-accessible">
            Bước 1 · Chụp hoặc chọn ảnh vỏ thuốc
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={scanning}
              onClick={() => cameraInputRef.current?.click()}
              className="btn-primary min-h-[44px] py-2.5 text-xs sm:text-sm"
            >
              <Camera className="h-4 w-4" aria-hidden />
              Chụp ảnh
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-border bg-bg px-3 py-2.5 text-xs font-semibold text-ink hover:bg-bg-subtle sm:text-sm"
            >
              <Upload className="h-4 w-4" aria-hidden />
              Tải ảnh lên
            </button>
          </div>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handleImageSelected(e.target.files?.[0])}
            className="hidden"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleImageSelected(e.target.files?.[0])}
            className="hidden"
          />

          {scanning ? (
            <div className="flex items-center gap-2 rounded-md border border-border-accent bg-surface-highlight px-3 py-2.5 text-xs font-medium text-primary-accessible">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Đang đọc chữ trên ảnh vỏ thuốc...
            </div>
          ) : null}

          {scanMessage ? (
            <div className="rounded-md border border-border bg-bg-subtle px-3 py-2.5 text-xs text-ink">
              {scanMessage}
            </div>
          ) : null}

          <div className="border-t border-border pt-3">
            <p className="mb-2 text-xs font-semibold text-ink-muted">
              Dùng tình huống mẫu thử nhanh:
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => applySampleCase("COLD_FEVER")}
                className="min-h-[40px] rounded-md border border-border-accent bg-surface-highlight px-3 py-2 text-left text-xs font-semibold text-primary-accessible hover:bg-accent"
              >
                Mẫu 1: Vỉ thuốc cảm hạ sốt mua ngoài
              </button>
              <button
                type="button"
                onClick={() => applySampleCase("JOINT_PAIN")}
                className="min-h-[40px] rounded-md border border-border-accent bg-surface-highlight px-3 py-2 text-left text-xs font-semibold text-primary-accessible hover:bg-accent"
              >
                Mẫu 2: Thuốc giảm đau khớp mua ngoài
              </button>
            </div>
          </div>
        </div>

        {/* Bước 2: Tìm & kiểm tra thuốc theo bệnh nhân + đơn đang uống */}
        <div
          className={`card space-y-3 p-5 ${compact ? "" : "lg:col-span-7"}`}
        >
          <p className="text-xs font-bold uppercase tracking-wide text-primary-accessible">
            Bước 2 · Tìm thuốc &amp; đối chiếu theo đơn đang uống
          </p>

          {mode === "CLINIC" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="outside-patient-select"
                  className="mb-1 block text-xs font-semibold text-ink-muted"
                >
                  Chọn bệnh nhân
                </label>
                <select
                  id="outside-patient-select"
                  value={selectedPatientId}
                  onChange={(e) => {
                    const nextPid = e.target.value;
                    setSelectedPatientId(nextPid);
                    const match = prescriptions.find(
                      (p) => p.patient_id === nextPid,
                    );
                    setSelectedPrescriptionId(match?.id ?? "");
                    clearStaleResult();
                  }}
                  className="min-h-[42px] w-full rounded-md border border-border-strong bg-bg px-3 py-2 text-sm text-ink"
                >
                  <option value="">-- Chưa chọn bệnh nhân --</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="outside-rx-select"
                  className="mb-1 block text-xs font-semibold text-ink-muted"
                >
                  Đơn thuốc đang uống (nếu có)
                </label>
                <select
                  id="outside-rx-select"
                  disabled={!selectedPatientId}
                  value={selectedPrescriptionId}
                  onChange={(e) => {
                    setSelectedPrescriptionId(e.target.value);
                    clearStaleResult();
                  }}
                  className="min-h-[42px] w-full rounded-md border border-border-strong bg-bg px-3 py-2 text-sm text-ink disabled:bg-bg-subtle disabled:text-ink-muted"
                >
                  <option value="">Chỉ kiểm tra theo hồ sơ bệnh nhân</option>
                  {patientPrescriptions.map((rx) => (
                    <option key={rx.id} value={rx.id}>
                      {rx.code}
                      {rx.diagnosis_note ? ` — ${rx.diagnosis_note}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <p className="rounded-md border border-border-accent bg-surface-highlight px-3 py-2 text-xs text-primary-accessible">
              Đang tự động đối chiếu trực tiếp với chính đơn thuốc trong Sổ
              thuốc này.
            </p>
          )}

          {mode === "CLINIC" && !selectedPatient ? (
            <div className="flex items-start gap-2 rounded-md border border-border-strong bg-bg-subtle px-3 py-2 text-xs text-ink-muted">
              <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                Chưa chọn bệnh nhân nên hệ thống sẽ gắn nhãn{" "}
                <strong className="text-ink">Chưa kiểm tra được</strong> thay vì
                Chưa thấy cảnh báo cho các thuốc chưa có xung đột thuốc–thuốc.
              </span>
            </div>
          ) : null}

          {/* Bộ lọc 5 nhãn trên toàn bộ danh mục */}
          <div className="space-y-2">
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label="Lọc danh mục thuốc theo nhãn kiểm tra"
            >
              {FILTER_TABS.map((tab) => {
                const isActive = activeFilter === tab;
                const count = catalogSearch.counts[tab];
                return (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setActiveFilter(tab);
                      setIsDropdownOpen(true);
                      setActiveOptionIndex(-1);
                    }}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${filterChipClasses(tab, isActive)}`}
                  >
                    <span>{OUTSIDE_FILTER_LABELS[tab]}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                        isActive && tab === "ALL"
                          ? "bg-white/20 text-white"
                          : "bg-black/5 text-current"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Ô tìm thuốc gộp duy nhất (tìm theo tên thương mại & hoạt chất, không dấu) */}
            <div ref={comboboxContainerRef} className="relative">
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-3 h-4 w-4 text-placeholder"
                  aria-hidden
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  role="combobox"
                  aria-expanded={isDropdownOpen}
                  aria-controls={listboxId}
                  aria-autocomplete="list"
                  aria-activedescendant={
                    isDropdownOpen && activeOptionIndex >= 0
                      ? `${listboxId}-opt-${activeOptionIndex}`
                      : undefined
                  }
                  aria-label="Tìm thuốc theo tên thương mại hoặc hoạt chất"
                  value={searchQuery}
                  onFocus={() => setIsDropdownOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsDropdownOpen(true);
                    setActiveOptionIndex(-1);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Tìm theo tên thuốc hoặc hoạt chất (vd: Panadol, paracetamol, ibuprofen)..."
                  className="min-h-[44px] w-full rounded-md border border-border-strong bg-bg py-2.5 pl-9 pr-16 text-sm text-ink transition-shadow focus:border-primary-accessible focus:outline-none focus:ring-2 focus:ring-primary-accessible/20"
                />
                <div className="absolute right-1.5 flex items-center gap-0.5">
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setActiveOptionIndex(-1);
                        searchInputRef.current?.focus();
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded text-ink-muted hover:bg-bg-subtle hover:text-ink"
                      aria-label="Xóa từ khóa tìm thuốc"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setIsDropdownOpen((prev) => !prev);
                      setActiveOptionIndex(-1);
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded text-ink-muted hover:bg-bg-subtle hover:text-ink"
                    aria-label={
                      isDropdownOpen
                        ? "Thu gọn danh sách gợi ý thuốc"
                        : "Mở danh sách gợi ý thuốc"
                    }
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        isDropdownOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden
                    />
                  </button>
                </div>
              </div>

              {isDropdownOpen ? (
                <div
                  id={listboxId}
                  role="listbox"
                  aria-label="Gợi ý thuốc trong danh mục"
                  className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-80 overflow-y-auto rounded-lg border border-border-strong bg-bg shadow-[var(--shadow-dropdown)]"
                >
                  <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-bg-subtle px-3 py-1.5 text-[11px] text-ink-muted">
                    <span>
                      Hiển thị{" "}
                      <strong className="font-mono text-ink">
                        {catalogSearch.filtered.length}
                      </strong>{" "}
                      / {catalogSearch.counts.ALL} thuốc
                      {activeFilter !== "ALL"
                        ? ` · Lọc: ${OUTSIDE_FILTER_LABELS[activeFilter]}`
                        : ""}
                    </span>
                    <span className="hidden sm:inline">
                      Nhãn tính bằng quy tắc y khoa cố định
                    </span>
                  </div>

                  {catalogSearch.filtered.length === 0 &&
                  !showAddUnmatchedOption ? (
                    <div className="px-4 py-6 text-center text-xs text-ink-muted">
                      Không có thuốc nào khớp từ khóa và nhãn lọc đang chọn.
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {catalogSearch.filtered.map((entry, idx) => {
                        const { drug, ingredientSummary, classification } =
                          entry;
                        const isHighlighted = idx === activeOptionIndex;
                        return (
                          <button
                            key={drug.id}
                            id={`${listboxId}-opt-${idx}`}
                            type="button"
                            role="option"
                            aria-selected={isHighlighted}
                            onMouseEnter={() => setActiveOptionIndex(idx)}
                            onClick={() => addCatalogDrug(drug)}
                            className={`flex min-h-[48px] w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                              isHighlighted
                                ? "bg-surface-highlight"
                                : "bg-bg hover:bg-bg-subtle"
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-baseline gap-x-2">
                                <span className="text-sm font-semibold text-ink">
                                  {drug.brand_name}
                                </span>
                                {drug.dosage_form ? (
                                  <span className="text-[11px] text-ink-muted">
                                    {drug.dosage_form}
                                  </span>
                                ) : null}
                              </div>
                              {ingredientSummary ? (
                                <p className="truncate text-xs text-ink-muted">
                                  {ingredientSummary}
                                </p>
                              ) : null}
                              {classification.shortReason ? (
                                <p
                                  className={`text-[11px] font-medium ${
                                    classification.code === "DANGER"
                                      ? "text-critical-fg"
                                      : classification.code === "CAUTION"
                                        ? "text-warning-fg"
                                        : "text-ink-muted"
                                  }`}
                                >
                                  Lý do: {classification.shortReason}
                                </p>
                              ) : null}
                            </div>

                            <SafetyBadge code={classification.code} />
                          </button>
                        );
                      })}

                      {showAddUnmatchedOption ? (
                        <button
                          id={`${listboxId}-opt-${catalogSearch.filtered.length}`}
                          type="button"
                          role="option"
                          aria-selected={
                            activeOptionIndex === catalogSearch.filtered.length
                          }
                          onMouseEnter={() =>
                            setActiveOptionIndex(catalogSearch.filtered.length)
                          }
                          onClick={() => addUnmatchedDrug(trimmedQuery)}
                          className={`flex min-h-[48px] w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                            activeOptionIndex === catalogSearch.filtered.length
                              ? "bg-surface-highlight"
                              : "bg-bg-subtle/60 hover:bg-bg-subtle"
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                              <Plus
                                className="h-3.5 w-3.5 shrink-0 text-primary-accessible"
                                aria-hidden
                              />
                              <span className="truncate">
                                Thêm thuốc ngoài danh mục: &ldquo;{trimmedQuery}
                                &rdquo;
                              </span>
                            </p>
                            <p className="text-[11px] font-medium text-ink-muted">
                              Lý do: Ngoài danh mục đối chiếu
                            </p>
                          </div>
                          <SafetyBadge code="UNVERIFIABLE" />
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          {outsideList.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-bg-subtle py-6 text-center text-xs text-ink-muted">
              Chưa có thuốc mua ngoài nào. Hãy chụp ảnh, chọn mẫu thử nhanh hoặc
              tìm thuốc ở ô gợi ý phía trên.
            </div>
          ) : (
            <div className="space-y-2">
              {outsideList.map((item) => {
                const rowEval = outsideRowEvaluations.get(item.id);
                const badgeCode: OutsideSafetyBadgeCode =
                  rowEval?.code ?? "UNVERIFIABLE";
                return (
                  <div
                    key={item.id}
                    className="space-y-2 rounded-md border border-border bg-bg-subtle px-3 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-[160px] flex-1 space-y-0.5">
                        <p className="text-sm font-semibold text-ink">
                          {item.detected_name}
                        </p>
                        {rowEval?.ingredientSummary ? (
                          <p className="text-[11px] text-ink-muted">
                            {rowEval.ingredientSummary}
                          </p>
                        ) : (
                          <p className="text-[11px] text-ink-muted">
                            Chưa khớp danh mục đối chiếu
                          </p>
                        )}
                      </div>
                      <SafetyBadge code={badgeCode} />
                    </div>

                    {rowEval?.shortReason ? (
                      <p
                        className={`text-[11px] font-medium ${
                          badgeCode === "DANGER"
                            ? "text-critical-fg"
                            : badgeCode === "CAUTION"
                              ? "text-warning-fg"
                              : "text-ink-muted"
                        }`}
                      >
                        Lý do: {rowEval.shortReason}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-1.5 text-ink-muted">
                          Viên/lần:
                          <input
                            type="number"
                            min={0.5}
                            max={6}
                            step={0.5}
                            value={item.dose_units_per_take}
                            onChange={(e) => {
                              const nextVal = Math.min(
                                6,
                                Math.max(0.5, Number(e.target.value) || 1),
                              );
                              clearStaleResult();
                              setOutsideList((prev) =>
                                prev.map((row) =>
                                  row.id === item.id
                                    ? { ...row, dose_units_per_take: nextVal }
                                    : row,
                                ),
                              );
                            }}
                            className="min-h-[34px] w-14 rounded border border-border-strong bg-bg px-1.5 py-1 text-center font-mono text-ink"
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-ink-muted">
                          Lần/ngày:
                          <input
                            type="number"
                            min={1}
                            max={4}
                            value={item.doses_per_day}
                            onChange={(e) => {
                              const nextVal = Math.min(
                                4,
                                Math.max(1, Number(e.target.value) || 1),
                              );
                              clearStaleResult();
                              setOutsideList((prev) =>
                                prev.map((row) =>
                                  row.id === item.id
                                    ? { ...row, doses_per_day: nextVal }
                                    : row,
                                ),
                              );
                            }}
                            className="min-h-[34px] w-12 rounded border border-border-strong bg-bg px-1.5 py-1 text-center font-mono text-ink"
                          />
                        </label>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          clearStaleResult();
                          setOutsideList((prev) =>
                            prev.filter((row) => row.id !== item.id),
                          );
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded px-2 py-1 text-ink-muted hover:bg-critical-bg hover:text-critical-fg"
                        aria-label={`Xóa ${item.detected_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {checkError ? (
            <p className="text-xs font-semibold text-critical-fg">
              {checkError}
            </p>
          ) : null}

          <button
            type="button"
            disabled={
              checking ||
              outsideList.length === 0 ||
              (mode === "CLINIC" && !selectedPatientId)
            }
            onClick={handleRunCheck}
            className="btn-primary min-h-[44px] w-full py-2.5 text-sm disabled:opacity-50"
          >
            {checking ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Đang đối chiếu với hồ sơ &amp; đơn thuốc...
              </>
            ) : (
              <>
                <ShieldAlert className="h-4 w-4" aria-hidden />
                Đối chiếu chi tiết với đơn đang uống
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bước 3: Kết quả đối chiếu chi tiết */}
      {result ? (
        <div
          className={`card p-6 ${
            result.check_status === "CRITICAL"
              ? "border-[#fecaca] bg-critical-bg/70"
              : result.check_status === "WARNING"
                ? "border-[#fde68a] bg-warning-bg/70"
                : result.check_status === "INCOMPLETE"
                  ? "border-border-strong bg-bg-subtle"
                  : "border-border-accent bg-surface-highlight"
          }`}
        >
          <div className="flex items-start gap-3">
            {result.check_status === "CRITICAL" ? (
              <AlertOctagon
                className="mt-0.5 h-7 w-7 shrink-0 text-critical-fg"
                aria-hidden
              />
            ) : result.check_status === "WARNING" ? (
              <AlertTriangle
                className="mt-0.5 h-7 w-7 shrink-0 text-warning-fg"
                aria-hidden
              />
            ) : result.check_status === "INCOMPLETE" ? (
              <HelpCircle
                className="mt-0.5 h-7 w-7 shrink-0 text-ink-muted"
                aria-hidden
              />
            ) : (
              <Info
                className="mt-0.5 h-7 w-7 shrink-0 text-primary-accessible"
                aria-hidden
              />
            )}
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                Bước 3 · Kết quả đối chiếu với hồ sơ &amp; đơn đang uống
              </p>
              <h3
                className={`text-xl font-bold ${
                  result.check_status === "CRITICAL"
                    ? "text-critical-fg"
                    : result.check_status === "WARNING"
                      ? "text-warning-fg"
                      : result.check_status === "INCOMPLETE"
                        ? "text-ink"
                        : "text-primary-accessible"
                }`}
              >
                {result.check_status === "CRITICAL"
                  ? "Nguy hiểm — Không nên tự ý uống chung"
                  : result.check_status === "WARNING"
                    ? "Thận trọng — Cần lưu ý trước khi uống chung"
                    : result.check_status === "INCOMPLETE"
                      ? result.checked_outside_count === 0
                        ? "Chưa kiểm tra được — Thuốc chưa khớp danh mục"
                        : "Chưa kiểm tra được đầy đủ — Có thuốc ngoài danh mục"
                      : "Chưa thấy cảnh báo — Chưa phát hiện kỵ thuốc hoặc trùng hoạt chất"}
              </h3>
              <p className="text-sm text-ink">
                {result.safety_report.summary_text}
              </p>
            </div>
          </div>

          {result.safety_report.alerts.length > 0 ? (
            <div className="mt-4 space-y-2">
              {result.safety_report.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-md border border-border bg-bg p-3.5 text-sm"
                >
                  <p className="font-bold text-ink">{alert.title}</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {alert.description}
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-ink">
                    Lời khuyên: {alert.clinical_advice}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {result.unmatched_names.length > 0 ? (
            <p className="mt-3 text-xs text-ink-muted">
              Một số thuốc chưa có trong danh mục đối chiếu:{" "}
              <strong>{result.unmatched_names.join(", ")}</strong>. Vui lòng hỏi
              thêm dược sĩ hoặc bác sĩ.
            </p>
          ) : null}
        </div>
      ) : null}

      <p className="text-xs text-ink-muted">
        Hệ thống chỉ dùng trí tuệ nhân tạo để đọc chữ trên vỏ thuốc; mọi nhãn{" "}
        <strong>Nguy hiểm</strong>, <strong>Thận trọng</strong>,{" "}
        <strong>Chưa thấy cảnh báo</strong> và{" "}
        <strong>Chưa kiểm tra được</strong> được tính trực tiếp bằng quy tắc y
        khoa cố định.
      </p>
    </div>
  );
}
