"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

import { formatVnd } from "@/lib/format-vi";
import { normalizeSearchText } from "@/lib/inventory-helpers";
import type { Drug } from "@/lib/types";

interface DrugSearchComboboxProps {
  id?: string;
  drugs: Drug[];
  ingredientsByDrugId: Record<string, string>;
  value: string;
  onChange: (drugId: string) => void;
  disabled?: boolean;
  unmatchedHint?: string | null;
  placeholder?: string;
}

export function DrugSearchCombobox({
  id,
  drugs,
  ingredientsByDrugId,
  value,
  onChange,
  disabled = false,
  unmatchedHint = null,
  placeholder = "Tìm theo tên thuốc, hoạt chất hoặc mã thuốc...",
}: DrugSearchComboboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedDrug = useMemo(
    () => drugs.find((d) => d.id === value) ?? null,
    [drugs, value],
  );

  const filteredDrugs = useMemo(() => {
    const norm = normalizeSearchText(query);
    if (!norm) {
      return drugs.slice(0, 40);
    }
    return drugs
      .filter((drug) => {
        const nameMatch = normalizeSearchText(drug.brand_name).includes(norm);
        const codeMatch = normalizeSearchText(drug.code).includes(norm);
        const ingText = ingredientsByDrugId[drug.id] ?? "";
        const ingMatch = normalizeSearchText(ingText).includes(norm);
        return nameMatch || codeMatch || ingMatch;
      })
      .slice(0, 40);
  }, [drugs, ingredientsByDrugId, query]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  function openDropdown() {
    if (disabled) return;
    setOpen(true);
    setQuery("");
    setActiveIndex(0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }

  function handleSelect(drug: Drug) {
    onChange(drug.id);
    setOpen(false);
    setQuery("");
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) =>
        filteredDrugs.length === 0
          ? 0
          : Math.min(prev + 1, filteredDrugs.length - 1),
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filteredDrugs[activeIndex];
      if (target) {
        handleSelect(target);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    }
  }

  const selectedIngText = selectedDrug
    ? ingredientsByDrugId[selectedDrug.id] ?? ""
    : "";

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openDropdown())}
        className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
          !selectedDrug && unmatchedHint
            ? "border-warning-fg/50 bg-warning-bg/60 text-warning-fg"
            : "border-border bg-bg text-ink hover:border-border-accent focus:border-primary focus:outline-none"
        }`}
      >
        <div className="min-w-0 flex-1">
          {selectedDrug ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate font-semibold text-ink">
                  {selectedDrug.brand_name}
                </span>
                <span className="shrink-0 rounded border border-border bg-bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                  {selectedDrug.code}
                </span>
              </div>
              <p className="truncate text-[11px] text-ink-muted">
                Đơn vị: {selectedDrug.unit} · Giá bán:{" "}
                <span className="font-mono font-medium text-ink">
                  {formatVnd(Number(selectedDrug.unit_price))}
                </span>
                {selectedIngText ? ` · ${selectedIngText}` : ""}
              </p>
            </>
          ) : (
            <span className="block truncate text-xs font-medium">
              {unmatchedHint
                ? `Chưa khớp tự động (${unmatchedHint}) — bấm để chọn thuốc`
                : "Chọn thuốc trong danh mục..."}
            </span>
          )}
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden
        />
      </button>

      {open ? (
        <div className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-xl border border-border-strong bg-bg shadow-xl">
          <div className="flex items-center gap-2 border-b border-border bg-bg-subtle px-3 py-2">
            <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              className="w-full bg-transparent text-xs text-ink placeholder:text-ink-muted/75 focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  inputRef.current?.focus();
                }}
                aria-label="Xóa từ khóa tìm thuốc"
                className="rounded p-0.5 text-ink-muted hover:bg-border/50 hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            ) : null}
          </div>

          <ul
            role="listbox"
            aria-label="Danh sách thuốc"
            className="max-h-60 overflow-y-auto py-1"
          >
            {filteredDrugs.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-ink-muted">
                Không tìm thấy thuốc hoặc hoạt chất phù hợp.
              </li>
            ) : (
              filteredDrugs.map((drug, idx) => {
                const isSelected = drug.id === value;
                const isHighlighted = idx === activeIndex;
                const ingText = ingredientsByDrugId[drug.id] ?? "";
                return (
                  <li
                    key={drug.id}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(drug)}
                    className={`cursor-pointer px-3 py-2 text-xs transition-colors ${
                      isSelected
                        ? "bg-surface-highlight"
                        : isHighlighted
                          ? "bg-bg-subtle"
                          : "bg-bg"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {drug.brand_name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] font-semibold text-primary">
                        {drug.code}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                      {drug.unit} · Bán{" "}
                      <span className="font-mono text-ink">
                        {formatVnd(Number(drug.unit_price))}
                      </span>
                      {ingText ? ` · ${ingText}` : ""}
                    </p>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
