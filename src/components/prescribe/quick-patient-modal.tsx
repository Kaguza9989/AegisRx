"use client";

import { useState } from "react";
import { AlertCircle, Check, Loader2, UserPlus, X } from "lucide-react";

import {
  CHRONIC_CONDITIONS,
  DEFAULT_PATIENT_PROFILE,
  type PatientSpecialProfile,
} from "@/lib/patient-profile";
import type { Patient } from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";
import { createPatientSchema } from "@/lib/validations/patient";

interface QuickPatientModalProps {
  initialKeyword?: string;
  currentYear: number;
  onClose: () => void;
  onCreated: (patient: Patient) => void;
}

const COMMON_ALLERGY_CHIPS = [
  "Amoxicillin",
  "Aspirin",
  "Ibuprofen",
  "Paracetamol",
  "Ciprofloxacin",
] as const;

const ALLERGY_SYNONYMS: Record<string, string> = {
  ACETAMINOPHEN: "PARACETAMOL",
  "PARACETAMOL (ACETAMINOPHEN)": "PARACETAMOL",
  "ASPIRIN (ACETYLSALICYLIC ACID)": "ASPIRIN",
  "ACETYLSALICYLIC ACID": "ASPIRIN",
  AMLODIPIN: "AMLODIPINE",
  CLORPHENIRAMIN: "CHLORPHENIRAMINE",
  CHLORPHENIRAMIN: "CHLORPHENIRAMINE",
  "CHLORPHENIRAMINE MALEATE": "CHLORPHENIRAMINE",
  "LEVOTHYROXINE SODIUM": "LEVOTHYROXINE",
  "METFORMIN HCL": "METFORMIN",
  "WARFARIN SODIUM": "WARFARIN",
};

function parseAllergyText(raw: string): string[] {
  const parts = raw
    .split(/[,;]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .map((code) => ALLERGY_SYNONYMS[code] ?? code);
  return Array.from(new Set(parts));
}

export function QuickPatientModal({
  initialKeyword = "",
  currentYear,
  onClose,
  onCreated,
}: QuickPatientModalProps) {
  const trimmedKeyword = initialKeyword.trim();
  const looksLikePhone =
    trimmedKeyword.length >= 4 && /^[0-9+\s.-]+$/.test(trimmedKeyword);

  const [fullName, setFullName] = useState(looksLikePhone ? "" : trimmedKeyword);
  const [birthYear, setBirthYear] = useState("");
  const [ageInput, setAgeInput] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [phone, setPhone] = useState(looksLikePhone ? trimmedKeyword : "");
  const [allergyText, setAllergyText] = useState("");
  const [specialProfile, setSpecialProfile] = useState<PatientSpecialProfile>({
    ...DEFAULT_PATIENT_PROFILE,
    chronicConditions: [],
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleBirthYearChange = (raw: string) => {
    const cleaned = raw.replace(/\D/g, "").slice(0, 4);
    setBirthYear(cleaned);
    if (cleaned.length === 4) {
      const yearNum = Number(cleaned);
      if (yearNum >= 1900 && yearNum <= currentYear) {
        setAgeInput(String(currentYear - yearNum));
      } else {
        setAgeInput("");
      }
    } else {
      setAgeInput("");
    }
  };

  const handleAgeChange = (raw: string) => {
    const cleaned = raw.replace(/\D/g, "").slice(0, 3);
    setAgeInput(cleaned);
    if (cleaned.length > 0) {
      const ageNum = Number(cleaned);
      if (ageNum >= 0 && ageNum <= 125) {
        setBirthYear(String(currentYear - ageNum));
      }
    } else {
      setBirthYear("");
    }
  };

  const parsedAllergies = parseAllergyText(allergyText);

  const toggleAllergyChip = (label: string) => {
    const code = label.toUpperCase();
    const exists = parsedAllergies.includes(code);
    const next = exists
      ? parsedAllergies.filter((a) => a !== code)
      : [...parsedAllergies, code];
    setAllergyText(next.join(", "));
  };

  const toggleChronic = (cond: string) => {
    setSpecialProfile((prev) => {
      const exists = prev.chronicConditions.includes(cond);
      return {
        ...prev,
        chronicConditions: exists
          ? prev.chronicConditions.filter((c) => c !== cond)
          : [...prev.chronicConditions, cond],
      };
    });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    if (!birthYear.trim()) {
      setFieldErrors({
        birth_year: "Vui lòng nhập Năm sinh hoặc Tuổi của bệnh nhân",
      });
      setSubmitError("Vui lòng kiểm tra lại thông tin bắt buộc.");
      return;
    }

    const parsed = createPatientSchema.safeParse({
      full_name: fullName,
      birth_year: birthYear,
      weight_kg: weightKg === "" ? null : weightKg,
      phone,
      allergies: parsedAllergies,
      notes: "",
      special_profile: specialProfile,
    });

    if (!parsed.success) {
      setFieldErrors(zodIssuesToFieldErrors(parsed.error.issues));
      setSubmitError("Thông tin bệnh nhân chưa hợp lệ. Vui lòng kiểm tra lại.");
      return;
    }

    setFieldErrors({});
    setSaving(true);

    try {
      const res = await fetch("/api/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await res.json().catch(() => ({}))) as {
        data?: Patient;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!res.ok || !data.data) {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        setSubmitError(data.error ?? "Không thể lưu hồ sơ bệnh nhân.");
        return;
      }

      onCreated(data.data);
    } catch {
      setSubmitError("Lỗi kết nối máy chủ khi tạo hồ sơ bệnh nhân.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-patient-modal-title"
    >
      <div className="card flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border bg-surface-highlight/70 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-accent bg-white text-primary">
              <UserPlus className="h-4 w-4" aria-hidden />
            </span>
            <div>
              <h2
                id="quick-patient-modal-title"
                className="text-base font-bold text-ink"
              >
                Thêm nhanh bệnh nhân mới
              </h2>
              <p className="text-xs text-ink-muted">
                Lưu thẳng vào hồ sơ phòng khám và chọn sẵn để kê đơn ngay.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-ink-muted hover:bg-white hover:text-ink"
            aria-label="Đóng hộp thoại"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-1 flex-col overflow-y-auto p-5"
        >
          <div className="space-y-4">
            {submitError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-[#fecaca] bg-critical-bg px-3 py-2.5 text-xs font-medium text-critical-fg"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{submitError}</span>
              </div>
            ) : null}

            {/* Họ và tên */}
            <div>
              <label
                htmlFor="quick-patient-name"
                className="mb-1 block text-xs font-semibold text-ink"
              >
                Họ và tên <span className="text-critical-fg">*</span>
              </label>
              <input
                id="quick-patient-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="VD: Nguyễn Thị Lan Anh"
                className="w-full rounded-md border border-border bg-white px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
              {fieldErrors.full_name ? (
                <p className="mt-1 text-xs font-medium text-critical-fg">
                  {fieldErrors.full_name}
                </p>
              ) : null}
            </div>

            {/* Năm sinh / Tuổi + Cân nặng */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="quick-patient-birthyear"
                  className="mb-1 block text-xs font-semibold text-ink"
                >
                  Năm sinh <span className="text-critical-fg">*</span>
                </label>
                <input
                  id="quick-patient-birthyear"
                  type="text"
                  inputMode="numeric"
                  value={birthYear}
                  onChange={(e) => handleBirthYearChange(e.target.value)}
                  placeholder="VD: 1985"
                  className="w-full rounded-md border border-border bg-white px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="quick-patient-age"
                  className="mb-1 block text-xs font-semibold text-ink"
                >
                  Hoặc nhập Tuổi <span className="text-critical-fg">*</span>
                </label>
                <input
                  id="quick-patient-age"
                  type="text"
                  inputMode="numeric"
                  value={ageInput}
                  onChange={(e) => handleAgeChange(e.target.value)}
                  placeholder="VD: 41"
                  className="w-full rounded-md border border-border bg-white px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="quick-patient-weight"
                  className="mb-1 block text-xs font-semibold text-ink"
                >
                  Cân nặng (kg)
                </label>
                <input
                  id="quick-patient-weight"
                  type="number"
                  step="0.5"
                  min={1}
                  max={300}
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="VD: 55"
                  className="w-full rounded-md border border-border bg-white px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                />
              </div>
            </div>
            {fieldErrors.birth_year || fieldErrors.weight_kg ? (
              <p className="-mt-2 text-xs font-medium text-critical-fg">
                {fieldErrors.birth_year ?? fieldErrors.weight_kg}
              </p>
            ) : null}

            {/* Số điện thoại */}
            <div>
              <label
                htmlFor="quick-patient-phone"
                className="mb-1 block text-xs font-semibold text-ink"
              >
                Số điện thoại{" "}
                <span className="font-normal text-ink-muted">
                  (dùng để mở khóa Sổ thuốc trên điện thoại)
                </span>
              </label>
              <input
                id="quick-patient-phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="VD: 0909123456"
                className="w-full rounded-md border border-border bg-white px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
              />
              {fieldErrors.phone ? (
                <p className="mt-1 text-xs font-medium text-critical-fg">
                  {fieldErrors.phone}
                </p>
              ) : null}
            </div>

            {/* Dị ứng thuốc */}
            <div>
              <label
                htmlFor="quick-patient-allergies"
                className="mb-1 block text-xs font-semibold text-ink"
              >
                Dị ứng thuốc{" "}
                <span className="font-normal text-ink-muted">
                  (cách nhau bằng dấu phẩy, ví dụ: Amoxicillin, Aspirin)
                </span>
              </label>
              <input
                id="quick-patient-allergies"
                type="text"
                value={allergyText}
                onChange={(e) => setAllergyText(e.target.value)}
                placeholder="VD: Amoxicillin, Aspirin"
                className="w-full rounded-md border border-border bg-white px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-ink-muted">Chọn nhanh:</span>
                {COMMON_ALLERGY_CHIPS.map((label) => {
                  const active = parsedAllergies.includes(label.toUpperCase());
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleAllergyChip(label)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                        active
                          ? "border-[#fecaca] bg-critical-bg text-critical-fg"
                          : "border-border bg-bg-subtle text-ink-muted hover:border-border-accent hover:text-ink"
                      }`}
                    >
                      {active ? <Check className="h-3 w-3" aria-hidden /> : null}
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tình trạng đặc biệt */}
            <div className="rounded-lg border border-border bg-bg-subtle/70 p-3.5">
              <p className="text-xs font-bold text-ink">
                Tình trạng đặc biệt cần kiểm tra chặt khi kê đơn
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    { key: "isPregnant", label: "Đang mang thai" },
                    { key: "isBreastfeeding", label: "Đang cho con bú" },
                    { key: "hasLiverDisease", label: "Bệnh lý về gan" },
                    { key: "hasKidneyDisease", label: "Bệnh lý về thận" },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-white px-2.5 py-2 font-medium text-ink hover:border-border-accent"
                  >
                    <input
                      type="checkbox"
                      checked={specialProfile[item.key]}
                      onChange={(e) =>
                        setSpecialProfile((prev) => ({
                          ...prev,
                          [item.key]: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-primary"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>

              <div className="mt-3 border-t border-border pt-2.5">
                <p className="mb-1.5 text-[11px] font-semibold text-ink-muted">
                  Bệnh mãn tính (nếu có):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {CHRONIC_CONDITIONS.map((cond) => {
                    const active =
                      specialProfile.chronicConditions.includes(cond);
                    return (
                      <label
                        key={cond}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
                          active
                            ? "border-[#fde68a] bg-warning-bg text-warning-fg"
                            : "border-border bg-white text-ink"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleChronic(cond)}
                          className="h-3.5 w-3.5 accent-primary"
                        />
                        {cond}
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-bg-subtle"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary px-5 py-2 text-sm disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Đang lưu hồ sơ...
                </>
              ) : (
                "Lưu & Chọn kê đơn"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
