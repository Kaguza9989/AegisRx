"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  FilePlus2,
  HeartPulse,
  Pencil,
  Phone,
  Scale,
  Search,
  ShieldAlert,
  UserPlus,
  Users,
  X,
} from "lucide-react";

import {
  CHRONIC_CONDITIONS,
  DEFAULT_PATIENT_PROFILE,
  parsePatientProfile,
  type PatientSpecialProfile,
} from "@/lib/patient-profile";
import type { ActiveIngredient, Patient } from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";
import { createPatientSchema } from "@/lib/validations/patient";

import { PatientSpecialBadges } from "./patient-special-badges";
import { PatientVitalsDialog } from "./patient-vitals-dialog";

type PatientFilter = "ALL" | "ALLERGY_ONLY";

interface PatientsManagerProps {
  initialPatients: Patient[];
  activeIngredients: ActiveIngredient[];
  currentYear: number;
  dbError?: string;
}

function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function PatientsManager({
  initialPatients,
  activeIngredients,
  currentYear,
  dbError,
}: PatientsManagerProps) {
  const router = useRouter();

  const [patients, setPatients] = useState<Patient[]>(initialPatients);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<PatientFilter>("ALL");

  // Modal state (thêm mới hoặc chỉnh sửa)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [fullName, setFullName] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedAllergies, setSelectedAllergies] = useState<string[]>([]);
  const [specialProfile, setSpecialProfile] = useState<PatientSpecialProfile>(
    DEFAULT_PATIENT_PROFILE,
  );
  const [ingredientSearch, setIngredientSearch] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [vitalsPatient, setVitalsPatient] = useState<Patient | null>(null);

  const ingredientByCode = useMemo(() => {
    const map = new Map<string, ActiveIngredient>();
    for (const ing of activeIngredients) {
      map.set(ing.code.toUpperCase(), ing);
    }
    return map;
  }, [activeIngredients]);

  const stats = useMemo(() => {
    let withAllergies = 0;
    let elderlyCount = 0;
    for (const p of patients) {
      if (Array.isArray(p.allergies) && p.allergies.length > 0) {
        withAllergies += 1;
      }
      if (p.birth_year && currentYear - p.birth_year >= 65) {
        elderlyCount += 1;
      }
    }
    return {
      total: patients.length,
      withAllergies,
      elderlyCount,
    };
  }, [patients, currentYear]);

  const filteredPatients = useMemo(() => {
    const q = normalizeText(searchQuery);
    return patients.filter((p) => {
      const allergies = Array.isArray(p.allergies) ? p.allergies : [];
      if (filterMode === "ALLERGY_ONLY" && allergies.length === 0) {
        return false;
      }
      if (!q) return true;

      const nameMatch = normalizeText(p.full_name).includes(q);
      const phoneMatch = normalizeText(p.phone ?? "").includes(q);
      const allergyMatch = allergies.some((code) => {
        const ing = ingredientByCode.get(code.toUpperCase());
        return (
          normalizeText(code).includes(q) ||
          normalizeText(ing?.name ?? "").includes(q)
        );
      });
      return nameMatch || phoneMatch || allergyMatch;
    });
  }, [patients, searchQuery, filterMode, ingredientByCode]);

  const filteredIngredients = useMemo(() => {
    const q = normalizeText(ingredientSearch);
    if (!q) return activeIngredients;
    return activeIngredients.filter(
      (ing) =>
        normalizeText(ing.name).includes(q) ||
        normalizeText(ing.code).includes(q) ||
        normalizeText(ing.category ?? "").includes(q),
    );
  }, [activeIngredients, ingredientSearch]);

  function openAddModal() {
    setEditingPatient(null);
    setFullName("");
    setBirthYear("");
    setWeightKg("");
    setPhone("");
    setNotes("");
    setSelectedAllergies([]);
    setSpecialProfile({ ...DEFAULT_PATIENT_PROFILE, chronicConditions: [] });
    setIngredientSearch("");
    setFieldErrors({});
    setSubmitError(null);
    setModalOpen(true);
  }

  function openEditModal(patient: Patient) {
    const parsedNotes = parsePatientProfile(patient.notes);
    setEditingPatient(patient);
    setFullName(patient.full_name);
    setBirthYear(patient.birth_year ? String(patient.birth_year) : "");
    setWeightKg(patient.weight_kg ? String(patient.weight_kg) : "");
    setPhone(patient.phone ?? "");
    setNotes(parsedNotes.cleanNotes);
    setSpecialProfile(parsedNotes.profile);
    setSelectedAllergies(
      Array.isArray(patient.allergies)
        ? patient.allergies.map((c) => c.toUpperCase())
        : [],
    );
    setIngredientSearch("");
    setFieldErrors({});
    setSubmitError(null);
    setModalOpen(true);
  }

  function toggleChronicCondition(label: string) {
    setSpecialProfile((prev) => ({
      ...prev,
      chronicConditions: prev.chronicConditions.includes(label)
        ? prev.chronicConditions.filter((c) => c !== label)
        : [...prev.chronicConditions, label],
    }));
  }

  function toggleAllergyCode(code: string) {
    const upper = code.toUpperCase();
    setSelectedAllergies((prev) =>
      prev.includes(upper)
        ? prev.filter((item) => item !== upper)
        : [...prev, upper],
    );
  }

  async function handleSavePatient(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const parsed = createPatientSchema.safeParse({
      full_name: fullName,
      birth_year: birthYear,
      weight_kg: weightKg,
      phone,
      allergies: selectedAllergies,
      notes,
      special_profile: specialProfile,
    });

    if (!parsed.success) {
      setFieldErrors(zodIssuesToFieldErrors(parsed.error.issues));
      setSubmitError("Vui lòng kiểm tra lại thông tin hồ sơ bệnh nhân.");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const isEditing = Boolean(editingPatient);
      const endpoint = isEditing
        ? `/api/patients/${editingPatient!.id}`
        : "/api/patients";
      const method = isEditing ? "PATCH" : "POST";

      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response.json()) as {
        data?: Patient;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!response.ok || !payload.data) {
        if (payload.fieldErrors) {
          setFieldErrors(payload.fieldErrors);
        }
        setSubmitError(
          payload.error ??
            (isEditing
              ? "Không thể cập nhật hồ sơ bệnh nhân."
              : "Không thể thêm bệnh nhân mới."),
        );
        return;
      }

      const savedPatient = payload.data;
      if (isEditing) {
        setPatients((prev) =>
          prev.map((p) => (p.id === savedPatient.id ? savedPatient : p)),
        );
        setSuccessBanner(
          `Đã cập nhật hồ sơ bệnh nhân ${savedPatient.full_name} và lưu vào lịch sử đối soát.`,
        );
      } else {
        setPatients((prev) => [savedPatient, ...prev]);
        setSuccessBanner(
          `Đã thêm bệnh nhân ${savedPatient.full_name} và lưu vào lịch sử đối soát.`,
        );
      }

      setModalOpen(false);
      router.refresh();
    } catch {
      setSubmitError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const parsedModalYear = Number(birthYear);
  const liveAgePreview =
    birthYear.trim() !== "" &&
    Number.isInteger(parsedModalYear) &&
    parsedModalYear >= 1900 &&
    parsedModalYear <= currentYear
      ? currentYear - parsedModalYear
      : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Bệnh nhân
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Lưu cân nặng, tuổi và các hoạt chất dị ứng để tự động kiểm tra an
            toàn thuốc và chặn kê nhầm thuốc gây dị ứng.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          disabled={Boolean(dbError)}
          className="btn-primary shrink-0 px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
        >
          <UserPlus className="h-4 w-4" aria-hidden />
          Thêm bệnh nhân mới
        </button>
      </div>

      {dbError ? (
        <div
          role="alert"
          className="rounded-xl border border-critical-fg/25 bg-critical-bg p-4 text-sm text-critical-fg"
        >
          <p className="font-bold">Chưa thể kết nối dữ liệu bệnh nhân</p>
          <p className="mt-1 text-xs leading-5">{dbError}</p>
        </div>
      ) : null}

      {successBanner ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-safe-fg/25 bg-safe-bg px-4 py-3 text-sm text-safe-fg">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            <span className="font-medium">{successBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="rounded p-1 hover:bg-safe-fg/10"
            aria-label="Đóng thông báo"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : null}

      {/* Thống kê bệnh nhân dạng lưới phẳng 1px */}
      <div className="overflow-hidden rounded-lg border border-border bg-border grid gap-px sm:grid-cols-3">
        <div className="bg-surface-highlight p-5">
          <p className="text-xs font-medium text-ink-muted">
            Tổng hồ sơ bệnh nhân
          </p>
          <p className="stat-num mt-2 text-3xl font-bold text-primary">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Đang quản lý tại phòng khám
          </p>
        </div>

        <div className="bg-bg p-5">
          <p className="text-xs font-medium text-ink-muted">
            Người có tiền sử dị ứng
          </p>
          <p className="stat-num mt-2 text-3xl font-bold text-critical-fg">
            {stats.withAllergies}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Tự động báo đỏ nếu kê nhầm thành phần dị ứng
          </p>
        </div>

        <div className="bg-bg p-5">
          <p className="text-xs font-medium text-ink-muted">
            Người cao tuổi (≥ 65 tuổi)
          </p>
          <p className="stat-num mt-2 text-3xl font-bold text-ink">
            {stats.elderlyCount}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Cần lưu ý chỉnh liều theo cân nặng &amp; sức khỏe
          </p>
        </div>
      </div>

      {/* Tìm kiếm & Lọc */}
      <div className="card flex flex-col gap-3 bg-bg p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tên bệnh nhân, SĐT hoặc hoạt chất dị ứng..."
            className="w-full rounded-lg border border-border bg-bg-subtle py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted/70 focus:border-primary focus:bg-bg focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterMode("ALL")}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              filterMode === "ALL"
                ? "border-border-accent bg-accent text-primary"
                : "border-border bg-bg text-ink-muted hover:bg-bg-subtle hover:text-ink"
            }`}
          >
            Tất cả ({patients.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("ALLERGY_ONLY")}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              filterMode === "ALLERGY_ONLY"
                ? "border-critical-fg/30 bg-critical-bg text-critical-fg"
                : "border-border bg-bg text-ink-muted hover:bg-bg-subtle hover:text-ink"
            }`}
          >
            Có dị ứng thuốc ({stats.withAllergies})
          </button>
        </div>
      </div>

      {/* Bảng danh sách bệnh nhân */}
      {filteredPatients.length === 0 ? (
        <div className="card flex flex-col items-center justify-center bg-bg px-6 py-14 text-center">
          <Users className="h-9 w-9 text-ink-muted" aria-hidden />
          <p className="mt-3 text-sm font-bold text-ink">
            Không có hồ sơ bệnh nhân nào phù hợp
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Thử đổi từ khóa tìm kiếm hoặc nhấn &ldquo;Thêm bệnh nhân mới&rdquo;.
          </p>
        </div>
      ) : (
        <div className="card overflow-hidden bg-bg">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-bg-subtle text-xs font-semibold text-ink-muted">
                  <th className="px-5 py-3.5">Bệnh nhân</th>
                  <th className="px-4 py-3.5">Năm sinh / Tuổi</th>
                  <th className="px-4 py-3.5">Cân nặng</th>
                  <th className="px-4 py-3.5">Số điện thoại</th>
                  <th className="px-4 py-3.5">Hoạt chất dị ứng</th>
                  <th className="px-5 py-3.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPatients.map((patient) => {
                  const allergies = Array.isArray(patient.allergies)
                    ? patient.allergies
                    : [];
                  const age = patient.birth_year
                    ? currentYear - patient.birth_year
                    : null;
                  const parsedNote = parsePatientProfile(patient.notes);

                  return (
                    <tr
                      key={patient.id}
                      className="align-top hover:bg-bg-subtle/60"
                    >
                      <td className="px-5 py-4">
                        <p className="font-bold text-ink">
                          {patient.full_name}
                        </p>
                        <div className="mt-1.5">
                          <PatientSpecialBadges
                            notes={patient.notes}
                            birthYear={patient.birth_year}
                            weightKg={patient.weight_kg}
                            currentYear={currentYear}
                          />
                        </div>
                        {parsedNote.cleanNotes ? (
                          <p className="mt-1.5 max-w-md text-xs leading-5 text-ink-muted">
                            {parsedNote.cleanNotes}
                          </p>
                        ) : null}
                        {parsedNote.profile.guardianPhone ? (
                          <p className="mt-1 text-[11px] text-ink-muted">
                            SĐT người thân:{" "}
                            <span className="font-mono font-medium text-ink">
                              {parsedNote.profile.guardianPhone}
                            </span>
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        {patient.birth_year ? (
                          <div>
                            <span className="font-mono font-semibold text-ink">
                              {patient.birth_year}
                            </span>
                            <span className="ml-1.5 text-xs text-ink-muted">
                              ({age} tuổi)
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        {patient.weight_kg ? (
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-ink">
                            <Scale
                              className="h-3.5 w-3.5 text-ink-muted"
                              aria-hidden
                            />
                            {patient.weight_kg} kg
                          </span>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        {patient.phone ? (
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-ink">
                            <Phone
                              className="h-3.5 w-3.5 text-ink-muted"
                              aria-hidden
                            />
                            {patient.phone}
                          </span>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        {allergies.length === 0 ? (
                          <span className="badge badge-safe">
                            An toàn · Không dị ứng
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {allergies.map((code) => {
                              const ing = ingredientByCode.get(
                                code.toUpperCase(),
                              );
                              return (
                                <span
                                  key={code}
                                  title={ing ? `${ing.name} (${code})` : code}
                                  className="badge badge-critical border border-critical-fg/25"
                                >
                                  <ShieldAlert
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden
                                  />
                                  <span className="font-mono">{code}</span>
                                  {ing ? (
                                    <span className="font-normal">
                                      · {ing.name}
                                    </span>
                                  ) : null}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(patient)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-ink hover:bg-bg-subtle"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden />
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => setVitalsPatient(patient)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary"
                          >
                            <HeartPulse className="h-3.5 w-3.5" aria-hidden />
                            Chỉ số tại nhà
                          </button>
                          <Link
                            href={`/dashboard/prescribe?patientId=${patient.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-border-accent bg-accent/55 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-accent"
                          >
                            <FilePlus2 className="h-3.5 w-3.5" aria-hidden />
                            Kê đơn
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {vitalsPatient ? (
        <PatientVitalsDialog
          patientId={vitalsPatient.id}
          patientName={vitalsPatient.full_name}
          onClose={() => setVitalsPatient(null)}
        />
      ) : null}

      {/* Modal Thêm / Sửa Bệnh nhân */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="patient-modal-title"
        >
          <div className="card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden border-border bg-bg shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
              <div>
                <h2
                  id="patient-modal-title"
                  className="text-lg font-bold text-ink"
                >
                  {editingPatient
                    ? "Cập nhật hồ sơ bệnh nhân"
                    : "Thêm hồ sơ bệnh nhân mới"}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Cân nặng và tiền sử dị ứng sẽ được dùng khi kiểm tra an toàn
                  thuốc lúc kê đơn.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-bg-subtle hover:text-ink"
                aria-label="Đóng cửa sổ bệnh nhân"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <form
              onSubmit={handleSavePatient}
              noValidate
              className="flex-1 space-y-4 overflow-y-auto px-6 py-5"
            >
              {submitError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-critical-fg/20 bg-critical-bg px-3.5 py-2.5 text-xs text-critical-fg"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>{submitError}</span>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="patient-fullname"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Họ và tên bệnh nhân{" "}
                    <span className="text-critical-fg">*</span>
                  </label>
                  <input
                    id="patient-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="VD: Nguyễn Thị Lan"
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
                  />
                  {fieldErrors.full_name ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {fieldErrors.full_name}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="patient-birth-year"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Năm sinh{" "}
                    {liveAgePreview !== null ? (
                      <span className="font-mono text-xs text-primary">
                        ({liveAgePreview} tuổi)
                      </span>
                    ) : null}
                  </label>
                  <input
                    id="patient-birth-year"
                    type="number"
                    min={1900}
                    max={currentYear}
                    value={birthYear}
                    onChange={(e) => setBirthYear(e.target.value)}
                    placeholder="VD: 1968"
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
                  />
                  {fieldErrors.birth_year ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {fieldErrors.birth_year}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="patient-weight"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Cân nặng (kg)
                  </label>
                  <input
                    id="patient-weight"
                    type="number"
                    min={1}
                    max={300}
                    step="0.5"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    placeholder="VD: 58"
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
                  />
                  {fieldErrors.weight_kg ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {fieldErrors.weight_kg}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="patient-phone"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Số điện thoại bệnh nhân
                  </label>
                  <input
                    id="patient-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="VD: 0909123456"
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
                  />
                  {fieldErrors.phone ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {fieldErrors.phone}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="patient-guardian-phone"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Số điện thoại người thân
                  </label>
                  <input
                    id="patient-guardian-phone"
                    type="tel"
                    value={specialProfile.guardianPhone}
                    onChange={(e) =>
                      setSpecialProfile((prev) => ({
                        ...prev,
                        guardianPhone: e.target.value,
                      }))
                    }
                    placeholder="VD: 0908112233"
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Nhóm tình trạng đặc biệt cần kiểm tra chặt khi kê đơn */}
              <div className="rounded-lg border border-border bg-surface-highlight/60 p-4 space-y-3">
                <p className="text-sm font-semibold text-ink">
                  Tình trạng sức khỏe đặc biệt
                </p>
                <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                  <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3 py-2 font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={specialProfile.isPregnant}
                      onChange={(e) =>
                        setSpecialProfile((prev) => ({
                          ...prev,
                          isPregnant: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-critical-fg"
                    />
                    Đang mang thai
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3 py-2 font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={specialProfile.isBreastfeeding}
                      onChange={(e) =>
                        setSpecialProfile((prev) => ({
                          ...prev,
                          isBreastfeeding: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-warning-fg"
                    />
                    Đang cho con bú
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3 py-2 font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={specialProfile.hasLiverDisease}
                      onChange={(e) =>
                        setSpecialProfile((prev) => ({
                          ...prev,
                          hasLiverDisease: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-critical-fg"
                    />
                    Có bệnh về gan
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-bg px-3 py-2 font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={specialProfile.hasKidneyDisease}
                      onChange={(e) =>
                        setSpecialProfile((prev) => ({
                          ...prev,
                          hasKidneyDisease: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-critical-fg"
                    />
                    Có bệnh về thận
                  </label>
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-medium text-ink-muted">
                    Bệnh mãn tính (chọn nếu có):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {CHRONIC_CONDITIONS.map((label) => {
                      const active =
                        specialProfile.chronicConditions.includes(label);
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => toggleChronicCondition(label)}
                          className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                            active
                              ? "border-border-accent bg-accent text-primary"
                              : "border-border bg-bg text-ink-muted hover:text-ink"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Chọn nhiều hoạt chất dị ứng từ active_ingredients */}
              <div className="rounded-xl border border-border bg-bg-subtle p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                    <AlertTriangle
                      className="h-4 w-4 text-critical-fg"
                      aria-hidden
                    />
                    Hoạt chất dị ứng (chọn từ danh mục dược điển)
                  </label>
                  <span className="font-mono text-xs font-semibold text-critical-fg">
                    Đã chọn: {selectedAllergies.length}
                  </span>
                </div>

                {selectedAllergies.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {selectedAllergies.map((code) => {
                      const ing = ingredientByCode.get(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => toggleAllergyCode(code)}
                          className="badge badge-critical border border-critical-fg/30 hover:opacity-85"
                        >
                          <span className="font-mono">{code}</span>
                          {ing ? (
                            <span className="font-normal">· {ing.name}</span>
                          ) : null}
                          <X className="ml-0.5 h-3 w-3" aria-hidden />
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-ink-muted">
                    Chưa chọn hoạt chất dị ứng nào. Tích chọn bên dưới nếu bệnh
                    nhân có tiền sử dị ứng thuốc.
                  </p>
                )}

                <div className="relative mt-3">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                    aria-hidden
                  />
                  <input
                    type="search"
                    value={ingredientSearch}
                    onChange={(e) => setIngredientSearch(e.target.value)}
                    placeholder="Lọc hoạt chất theo tên, mã code hoặc nhóm..."
                    className="w-full rounded-lg border border-border bg-bg py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted/70 focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="mt-2.5 max-h-44 space-y-1 overflow-y-auto rounded-lg border border-border bg-bg p-2">
                  {filteredIngredients.length === 0 ? (
                    <p className="px-2 py-3 text-center text-xs text-ink-muted">
                      Không tìm thấy hoạt chất phù hợp trong danh mục.
                    </p>
                  ) : (
                    filteredIngredients.map((ing) => {
                      const upperCode = ing.code.toUpperCase();
                      const checked = selectedAllergies.includes(upperCode);
                      return (
                        <button
                          key={ing.id}
                          type="button"
                          onClick={() => toggleAllergyCode(upperCode)}
                          className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                            checked
                              ? "bg-critical-bg text-critical-fg font-semibold"
                              : "hover:bg-bg-subtle text-ink"
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="font-medium">{ing.name}</span>
                            <span className="ml-2 font-mono text-[11px] opacity-80">
                              [{upperCode}]
                            </span>
                            {ing.category ? (
                              <span className="ml-2 text-[11px] opacity-75">
                                · {ing.category}
                              </span>
                            ) : null}
                          </div>
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-critical-fg bg-critical-fg text-white"
                                : "border-border bg-bg"
                            }`}
                          >
                            {checked ? (
                              <Check className="h-3 w-3" aria-hidden />
                            ) : null}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="patient-notes"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Ghi chú lâm sàng / Bệnh nền
                </label>
                <textarea
                  id="patient-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Tiền sử bệnh lý mạn tính, suy gan/thận hoặc lưu ý theo dõi..."
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
                />
                {fieldErrors.notes ? (
                  <p className="mt-1 text-xs font-medium text-critical-fg">
                    {fieldErrors.notes}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-border bg-bg px-4 py-2 text-sm font-semibold text-ink hover:bg-bg-subtle"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary px-5 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Đang lưu..."
                    : editingPatient
                      ? "Lưu thay đổi"
                      : "Tạo hồ sơ bệnh nhân"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
