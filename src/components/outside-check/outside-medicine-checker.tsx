"use client";

import { useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";

import type { SafetyReport } from "@/lib/clinical/safety-engine";
import type { Drug, Patient } from "@/lib/types";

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
  catalogDrugs: Pick<Drug, "id" | "code" | "brand_name" | "unit">[];
  patients?: Pick<Patient, "id" | "full_name" | "birth_year" | "weight_kg">[];
  prescriptions?: ActivePrescriptionOption[];
  compact?: boolean;
}

export function OutsideMedicineChecker({
  mode,
  shareToken,
  catalogDrugs,
  patients = [],
  prescriptions = [],
  compact = false,
}: OutsideMedicineCheckerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [selectedPatientId, setSelectedPatientId] = useState(
    patients[0]?.id ?? "",
  );
  const [selectedPrescriptionId, setSelectedPrescriptionId] = useState(() => {
    const firstPatientId = patients[0]?.id;
    const match = prescriptions.find((p) => p.patient_id === firstPatientId);
    return match?.id ?? "";
  });

  const [outsideList, setOutsideList] = useState<OutsideDrugRow[]>([]);
  const [manualName, setManualName] = useState("");
  const [manualDrugId, setManualDrugId] = useState(catalogDrugs[0]?.id ?? "");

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

  const patientPrescriptions = prescriptions.filter(
    (p) => p.patient_id === selectedPatientId,
  );

  const handleImageSelected = async (file: File | undefined) => {
    if (!file) return;
    setScanning(true);
    setScanMessage(null);
    setResult(null);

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
          "Chưa đọc rõ chữ trên ảnh, bạn có thể gõ nhanh tên thuốc bên dưới.",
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
        "Chưa đọc rõ chữ trên ảnh, bạn có thể gõ nhanh tên thuốc bên dưới.",
      );
    } finally {
      setScanning(false);
    }
  };

  const applySampleCase = (sample: "COLD_FEVER" | "JOINT_PAIN") => {
    setResult(null);
    setCheckError(null);
    if (sample === "COLD_FEVER") {
      const para = catalogDrugs.find((d) => d.code === "PANADOL_EXTRA");
      const decolgen = catalogDrugs.find((d) => d.code === "DECOLGEN_FORTE");
      setScanMessage(
        "Đã nạp mẫu 1: Vỉ thuốc cảm hạ sốt mua ngoài (dùng thử phát hiện trùng thành phần / quá liều).",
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

  const handleAddManual = () => {
    const trimmed = manualName.trim();
    if (trimmed) {
      const found = catalogDrugs.find((d) =>
        d.brand_name.toLowerCase().includes(trimmed.toLowerCase()),
      );
      setOutsideList((prev) => [
        ...prev,
        {
          id: `manual-${Date.now()}`,
          detected_name: trimmed,
          matched_drug_id: found?.id ?? null,
          dose_units_per_take: 1,
          doses_per_day: 2,
        },
      ]);
      setManualName("");
      return;
    }

    const picked = catalogDrugs.find((d) => d.id === manualDrugId);
    if (!picked) return;
    setOutsideList((prev) => [
      ...prev,
      {
        id: `pick-${Date.now()}`,
        detected_name: picked.brand_name,
        matched_drug_id: picked.id,
        dose_units_per_take: 1,
        doses_per_day: 2,
      },
    ]);
  };

  const handleRunCheck = async () => {
    if (outsideList.length === 0) {
      setCheckError("Vui lòng thêm ít nhất 1 thuốc mua ngoài trước khi kiểm tra.");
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
        setCheckError(data.error ?? "Không thể đối chiếu an toàn lúc này.");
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
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            Bước 1 · Chụp hoặc chọn ảnh vỏ thuốc
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={scanning}
              onClick={() => cameraInputRef.current?.click()}
              className="btn-primary py-2.5 text-xs sm:text-sm"
            >
              <Camera className="h-4 w-4" aria-hidden />
              Chụp ảnh
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-bg px-3 py-2.5 text-xs font-semibold text-ink hover:bg-bg-subtle sm:text-sm"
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
            <div className="flex items-center gap-2 rounded-md border border-border-accent bg-surface-highlight px-3 py-2.5 text-xs font-medium text-primary">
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
                className="rounded-md border border-border-accent bg-surface-highlight px-3 py-2 text-left text-xs font-semibold text-primary hover:bg-accent"
              >
                Mẫu 1: Vỉ thuốc cảm hạ sốt mua ngoài
              </button>
              <button
                type="button"
                onClick={() => applySampleCase("JOINT_PAIN")}
                className="rounded-md border border-border-accent bg-surface-highlight px-3 py-2 text-left text-xs font-semibold text-primary hover:bg-accent"
              >
                Mẫu 2: Thuốc giảm đau khớp mua ngoài
              </button>
            </div>
          </div>
        </div>

        {/* Bước 2: Kiểm tra lại tên thuốc & đối chiếu */}
        <div
          className={`card space-y-3 p-5 ${compact ? "" : "lg:col-span-7"}`}
        >
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            Bước 2 · Kiểm tra lại tên thuốc &amp; đơn đang uống
          </p>

          {mode === "CLINIC" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-muted">
                  Chọn bệnh nhân
                </label>
                <select
                  value={selectedPatientId}
                  onChange={(e) => {
                    const nextPid = e.target.value;
                    setSelectedPatientId(nextPid);
                    const match = prescriptions.find(
                      (p) => p.patient_id === nextPid,
                    );
                    setSelectedPrescriptionId(match?.id ?? "");
                  }}
                  className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-muted">
                  Đơn thuốc đang uống (nếu có)
                </label>
                <select
                  value={selectedPrescriptionId}
                  onChange={(e) => setSelectedPrescriptionId(e.target.value)}
                  className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink"
                >
                  <option value="">Chỉ kiểm tra theo hồ sơ bệnh nhân</option>
                  {patientPrescriptions.map((rx) => (
                    <option key={rx.id} value={rx.id}>
                      {rx.code} {rx.diagnosis_note ? `— ${rx.diagnosis_note}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <p className="rounded-md border border-border-accent bg-surface-highlight px-3 py-2 text-xs text-primary">
              Đang tự động đối chiếu với chính đơn thuốc trong Sổ thuốc này.
            </p>
          )}

          {/* Thêm thuốc bằng tay */}
          <div className="grid gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Gõ nhanh tên thuốc (vd: Panadol, Ibuprofen)..."
              className="rounded-md border border-border bg-bg px-3 py-2 text-xs text-ink sm:col-span-5"
            />
            <select
              value={manualDrugId}
              onChange={(e) => setManualDrugId(e.target.value)}
              className="rounded-md border border-border bg-bg px-2.5 py-2 text-xs text-ink sm:col-span-4"
            >
              {catalogDrugs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.brand_name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddManual}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-border bg-bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:bg-accent hover:text-primary sm:col-span-3"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Thêm vào
            </button>
          </div>

          {outsideList.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-bg-subtle py-6 text-center text-xs text-ink-muted">
              Chưa có thuốc mua ngoài nào. Hãy chụp ảnh, chọn mẫu thử nhanh hoặc
              thêm bằng tay.
            </div>
          ) : (
            <div className="space-y-2">
              {outsideList.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-bg-subtle px-3 py-2 text-xs"
                >
                  <input
                    type="text"
                    value={item.detected_name}
                    onChange={(e) =>
                      setOutsideList((prev) =>
                        prev.map((row) =>
                          row.id === item.id
                            ? {
                                ...row,
                                detected_name: e.target.value,
                                matched_drug_id: null,
                              }
                            : row,
                        ),
                      )
                    }
                    className="min-w-[160px] flex-1 rounded border border-border bg-bg px-2 py-1 font-semibold text-ink"
                  />
                  <label className="flex items-center gap-1 text-ink-muted">
                    Lần/ngày:
                    <input
                      type="number"
                      min={1}
                      max={4}
                      value={item.doses_per_day}
                      onChange={(e) =>
                        setOutsideList((prev) =>
                          prev.map((row) =>
                            row.id === item.id
                              ? { ...row, doses_per_day: Number(e.target.value) }
                              : row,
                          ),
                        )
                      }
                      className="w-12 rounded border border-border bg-bg px-1.5 py-1 text-center font-mono text-ink"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setOutsideList((prev) =>
                        prev.filter((row) => row.id !== item.id),
                      )
                    }
                    className="rounded p-1 text-ink-muted hover:bg-critical-bg hover:text-critical-fg"
                    aria-label="Xóa thuốc"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              ))}
            </div>
          )}

          {checkError ? (
            <p className="text-xs font-semibold text-critical-fg">
              {checkError}
            </p>
          ) : null}

          <button
            type="button"
            disabled={checking || outsideList.length === 0}
            onClick={handleRunCheck}
            className="btn-primary w-full py-2.5 text-sm disabled:opacity-50"
          >
            {checking ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Đang đối chiếu an toàn...
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" aria-hidden />
                Kiểm tra uống chung có an toàn không
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bước 3: Kết quả đối chiếu an toàn */}
      {result ? (
        <div
          className={`card p-6 ${
            result.check_status === "CRITICAL"
              ? "border-[#fecaca] bg-critical-bg/70"
              : result.check_status === "WARNING" ||
                  result.check_status === "INCOMPLETE"
                ? "border-[#fde68a] bg-warning-bg/70"
                : "border-[#bbf7d0] bg-safe-bg/70"
          }`}
        >
          <div className="flex items-start gap-3">
            {result.check_status === "CRITICAL" ? (
              <AlertOctagon
                className="mt-0.5 h-7 w-7 shrink-0 text-critical-fg"
                aria-hidden
              />
            ) : result.check_status === "WARNING" ||
              result.check_status === "INCOMPLETE" ? (
              <AlertTriangle
                className="mt-0.5 h-7 w-7 shrink-0 text-warning-fg"
                aria-hidden
              />
            ) : (
              <CheckCircle2
                className="mt-0.5 h-7 w-7 shrink-0 text-safe-fg"
                aria-hidden
              />
            )}
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                Bước 3 · Kết quả đối chiếu an toàn
              </p>
              <h3
                className={`text-xl font-bold ${
                  result.check_status === "CRITICAL"
                    ? "text-critical-fg"
                    : result.check_status === "WARNING" ||
                        result.check_status === "INCOMPLETE"
                      ? "text-warning-fg"
                      : "text-safe-fg"
                }`}
              >
                {result.check_status === "CRITICAL"
                  ? "Nguy hiểm — Không nên tự ý uống chung"
                  : result.check_status === "WARNING"
                    ? "Cần lưu ý trước khi uống chung"
                    : result.check_status === "INCOMPLETE"
                      ? result.checked_outside_count === 0
                        ? "Chưa kiểm tra được — Không thể kết luận an toàn"
                        : "Chưa kiểm tra đầy đủ — Chưa thể kết luận an toàn"
                      : "An toàn — Chưa phát hiện kỵ thuốc hoặc trùng chất"}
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
        Hệ thống chỉ dùng trí tuệ nhân tạo để đọc chữ trên vỏ thuốc; kết quả kiểm
        tra trùng chất và kỵ thuốc được tính toán theo quy tắc y khoa cố định.
      </p>
    </div>
  );
}
