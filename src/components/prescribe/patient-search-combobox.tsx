"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  Baby,
  Check,
  ChevronDown,
  Search,
  UserPlus,
  X,
} from "lucide-react";

import {
  normalizeDigits,
  normalizeVietnameseSearch,
} from "@/lib/patient-dedup";
import {
  isPediatricOrLowWeight,
  parsePatientProfile,
} from "@/lib/patient-profile";
import type { Patient } from "@/lib/types";

interface PatientSearchComboboxProps {
  patients: Patient[];
  selectedPatientId: string;
  currentYear: number;
  onSelect: (patientId: string) => void;
  onOpenQuickCreate: (initialKeyword?: string) => void;
}

interface PatientWarningChips {
  hasAllergy: boolean;
  allergyTitle: string;
  isPregnant: boolean;
  isBreastfeeding: boolean;
  hasLiverOrKidney: boolean;
  organLabel: string;
  hasChronic: boolean;
  chronicLabel: string;
  isPediatric: boolean;
}

function getWarningChips(
  patient: Patient,
  currentYear: number,
): PatientWarningChips {
  const { profile } = parsePatientProfile(patient.notes);
  const allergies = Array.isArray(patient.allergies) ? patient.allergies : [];
  const ped = isPediatricOrLowWeight(
    patient.birth_year,
    patient.weight_kg,
    currentYear,
  );
  const organParts: string[] = [];
  if (profile.hasLiverDisease) organParts.push("Gan");
  if (profile.hasKidneyDisease) organParts.push("Thận");

  return {
    hasAllergy: allergies.length > 0,
    allergyTitle: allergies.join(", "),
    isPregnant: profile.isPregnant,
    isBreastfeeding: profile.isBreastfeeding,
    hasLiverOrKidney: profile.hasLiverDisease || profile.hasKidneyDisease,
    organLabel: organParts.join(" · "),
    hasChronic: profile.chronicConditions.length > 0,
    chronicLabel: profile.chronicConditions.join(", "),
    isPediatric: ped.isPediatric,
  };
}

export function PatientSearchCombobox({
  patients,
  selectedPatientId,
  currentYear,
  onSelect,
  onOpenQuickCreate,
}: PatientSearchComboboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? null,
    [patients, selectedPatientId],
  );

  const filteredPatients = useMemo(() => {
    const raw = searchQuery.trim();
    if (!raw) return patients;

    const normQuery = normalizeVietnameseSearch(raw);
    const queryTokens = normQuery.split(" ").filter(Boolean);
    const digitQuery = normalizeDigits(raw);

    return patients.filter((p) => {
      const normName = normalizeVietnameseSearch(p.full_name);
      const nameMatches =
        queryTokens.length > 0 &&
        queryTokens.every((token) => normName.includes(token));

      const phoneDigits = normalizeDigits(p.phone);
      const phoneMatches =
        digitQuery.length > 0 && phoneDigits.includes(digitQuery);

      return nameMatches || phoneMatches;
    });
  }, [patients, searchQuery]);

  // Đóng dropdown khi bấm ra ngoài
  useEffect(() => {
    const handleOutsideMouseDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setSearchQuery("");
      }
    };
    document.addEventListener("mousedown", handleOutsideMouseDown);
    return () =>
      document.removeEventListener("mousedown", handleOutsideMouseDown);
  }, []);

  const selectedDisplayText = useMemo(() => {
    if (!selectedPatient) return "";
    const parts: string[] = [selectedPatient.full_name];
    if (selectedPatient.birth_year && selectedPatient.birth_year > 1900) {
      parts.push(`${currentYear - selectedPatient.birth_year} tuổi`);
    }
    if (selectedPatient.weight_kg) {
      parts.push(`${selectedPatient.weight_kg} kg`);
    }
    if (selectedPatient.phone) {
      parts.push(selectedPatient.phone);
    }
    return parts.join(" · ");
  }, [selectedPatient, currentYear]);

  const handleChoosePatient = (patientId: string) => {
    onSelect(patientId);
    setIsOpen(false);
    setSearchQuery("");
    inputRef.current?.blur();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (event.key === "ArrowDown" || event.key === "Enter") {
        event.preventDefault();
        setIsOpen(true);
        setHighlightIndex(0);
      }
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      setIsOpen(false);
      setSearchQuery("");
      inputRef.current?.blur();
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredPatients.length > 0) {
        setHighlightIndex((prev) => (prev + 1) % filteredPatients.length);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredPatients.length > 0) {
        setHighlightIndex(
          (prev) =>
            (prev - 1 + filteredPatients.length) % filteredPatients.length,
        );
      }
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const target =
        filteredPatients[highlightIndex] ?? filteredPatients[0] ?? null;
      if (target) {
        handleChoosePatient(target.id);
      } else if (searchQuery.trim()) {
        setIsOpen(false);
        const keyword = searchQuery.trim();
        setSearchQuery("");
        onOpenQuickCreate(keyword);
      }
    }
  };

  const trimmedQuery = searchQuery.trim();

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`flex items-center rounded-md border bg-bg transition-colors ${
          isOpen
            ? "border-primary ring-2 ring-accent"
            : "border-border hover:border-border-accent"
        }`}
      >
        <Search
          className="ml-3 h-4 w-4 shrink-0 text-ink-muted"
          aria-hidden
        />
        <input
          ref={inputRef}
          id="patient-combobox-input"
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls="patient-combobox-listbox"
          aria-autocomplete="list"
          autoComplete="off"
          value={isOpen ? searchQuery : selectedDisplayText}
          placeholder={
            selectedPatient
              ? `Tìm tên (vd: minh, gia bao) hoặc SĐT...`
              : "Gõ tên hoặc số điện thoại để tìm bệnh nhân..."
          }
          onFocus={() => {
            setIsOpen(true);
            setHighlightIndex(0);
          }}
          onClick={() => {
            if (!isOpen) {
              setIsOpen(true);
              setHighlightIndex(0);
            }
          }}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
            setHighlightIndex(0);
          }}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none"
        />

        {isOpen && searchQuery ? (
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setHighlightIndex(0);
              inputRef.current?.focus();
            }}
            className="mr-1 rounded p-1 text-ink-muted hover:bg-bg-subtle hover:text-ink"
            aria-label="Xóa từ khóa tìm kiếm"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}

        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
              setSearchQuery("");
            } else {
              setIsOpen(true);
              setHighlightIndex(0);
              inputRef.current?.focus();
            }
          }}
          className="mr-1.5 rounded p-1 text-ink-muted hover:bg-bg-subtle hover:text-ink"
          aria-label={
            isOpen ? "Đóng danh sách bệnh nhân" : "Mở danh sách bệnh nhân"
          }
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform ${
              isOpen ? "rotate-180 text-primary" : ""
            }`}
            aria-hidden
          />
        </button>
      </div>

      {isOpen ? (
        <div
          id="patient-combobox-listbox"
          role="listbox"
          aria-label="Danh sách bệnh nhân"
          className="absolute z-40 mt-1.5 max-h-80 w-full overflow-y-auto rounded-lg border border-border bg-white shadow-[0_8px_28px_rgba(15,23,42,0.12)]"
        >
          <div className="sticky top-0 flex items-center justify-between border-b border-border bg-bg-subtle px-3 py-1.5 text-[11px] font-medium text-ink-muted">
            <span>
              {trimmedQuery
                ? `Tìm thấy ${filteredPatients.length} bệnh nhân`
                : `Tổng ${patients.length} hồ sơ bệnh nhân`}
            </span>
            <span>Gõ tên không dấu hoặc SĐT để lọc nhanh</span>
          </div>

          {filteredPatients.length === 0 ? (
            <div className="space-y-3 p-4 text-center">
              <p className="text-xs text-ink-muted">
                Không tìm thấy bệnh nhân nào khớp với{" "}
                <strong className="text-ink">&ldquo;{trimmedQuery}&rdquo;</strong>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  const keyword = trimmedQuery;
                  setSearchQuery("");
                  onOpenQuickCreate(keyword);
                }}
                className="btn-primary w-full py-2.5 text-sm shadow-xs"
              >
                <UserPlus className="h-4 w-4" aria-hidden />
                + Thêm bệnh nhân mới &ldquo;{trimmedQuery}&rdquo;
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-border/70 py-1">
              {filteredPatients.map((patient, idx) => {
                const isSelected = patient.id === selectedPatientId;
                const isHighlighted = idx === highlightIndex;
                const age =
                  patient.birth_year && patient.birth_year > 1900
                    ? currentYear - patient.birth_year
                    : null;
                const chips = getWarningChips(patient, currentYear);

                return (
                  <li
                    key={patient.id}
                    role="option"
                    aria-selected={isSelected}
                  >
                    <button
                      type="button"
                      onMouseEnter={() => setHighlightIndex(idx)}
                      onClick={() => handleChoosePatient(patient.id)}
                      className={`flex w-full items-start justify-between gap-2 px-3.5 py-2.5 text-left transition-colors ${
                        isSelected
                          ? "bg-surface-highlight"
                          : isHighlighted
                            ? "bg-bg-subtle"
                            : "bg-white hover:bg-bg-subtle"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-semibold text-ink">
                            {patient.full_name}
                          </span>
                          <span className="text-xs text-ink-muted">
                            {age !== null ? `${age} tuổi` : "Chưa rõ tuổi"}
                            {patient.weight_kg ? ` · ${patient.weight_kg} kg` : ""}
                            {patient.phone ? ` · ${patient.phone}` : ""}
                          </span>
                        </div>

                        {chips.hasAllergy ||
                        chips.isPregnant ||
                        chips.isBreastfeeding ||
                        chips.hasLiverOrKidney ||
                        chips.hasChronic ||
                        chips.isPediatric ? (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {chips.hasAllergy ? (
                              <span
                                title={`Dị ứng: ${chips.allergyTitle}`}
                                className="badge badge-critical text-[10px]"
                              >
                                <AlertOctagon className="h-2.5 w-2.5" aria-hidden />
                                Dị ứng
                              </span>
                            ) : null}
                            {chips.isPregnant ? (
                              <span className="badge badge-critical text-[10px]">
                                <Baby className="h-2.5 w-2.5" aria-hidden />
                                Mang thai
                              </span>
                            ) : null}
                            {chips.isBreastfeeding ? (
                              <span className="badge badge-warning text-[10px]">
                                Cho con bú
                              </span>
                            ) : null}
                            {chips.hasLiverOrKidney ? (
                              <span className="badge badge-warning text-[10px]">
                                Bệnh {chips.organLabel}
                              </span>
                            ) : null}
                            {chips.hasChronic ? (
                              <span
                                title={chips.chronicLabel}
                                className="badge badge-mild text-[10px]"
                              >
                                Bệnh nền
                              </span>
                            ) : null}
                            {chips.isPediatric ? (
                              <span className="badge badge-warning text-[10px]">
                                Trẻ em
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {isSelected ? (
                        <Check
                          className="mt-1 h-4 w-4 shrink-0 text-primary"
                          aria-hidden
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
