"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FilePlus2,
  Pill,
  Search,
  ShieldCheck,
} from "lucide-react";

import {
  DRUG_VISUAL_CATEGORY_LIST,
  resolveDrugVisual,
  type DrugVisualCategoryId,
} from "@/lib/clinical/drug-visuals";
import { formatNumberVi, formatVnd } from "@/lib/format-vi";
import type { EnrichedDrugCatalogItem } from "@/lib/types";

interface DrugLookupCatalogProps {
  drugs: EnrichedDrugCatalogItem[];
  mode: "CLINIC" | "PUBLIC";
  initialQuery?: string;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function mealLabel(timing: EnrichedDrugCatalogItem["meal_timing"]): string {
  if (timing === "BEFORE_MEAL") return "Trước ăn 30 phút";
  if (timing === "AFTER_MEAL") return "Sau bữa ăn";
  return "Không phụ thuộc bữa ăn";
}

export function DrugLookupCatalog({
  drugs,
  mode,
  initialQuery = "",
}: DrugLookupCatalogProps) {
  const [query, setQuery] = useState(initialQuery);
  const [groupFilter, setGroupFilter] = useState("ALL");
  const [visualFilter, setVisualFilter] = useState<
    "ALL" | DrugVisualCategoryId
  >("ALL");
  const [reviewFilter, setReviewFilter] = useState<
    "ALL" | "VERIFIED" | "PENDING_REVIEW"
  >("ALL");

  const visualCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const d of drugs) {
      const cat = resolveDrugVisual(d).categoryId;
      counts[cat] = (counts[cat] ?? 0) + 1;
    }
    return counts;
  }, [drugs]);

  const groups = useMemo(() => {
    const set = new Set<string>();
    for (const d of drugs) {
      set.add(d.therapeutic_group);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [drugs]);

  const stats = useMemo(() => {
    const verified = drugs.filter((d) => d.review_status === "VERIFIED").length;
    const pending = drugs.length - verified;
    const ingredientSet = new Set<string>();
    for (const d of drugs) {
      for (const ing of d.ingredients) {
        ingredientSet.add(ing.code.toUpperCase());
      }
    }
    return {
      total: drugs.length,
      verified,
      pending,
      ingredientsCount: ingredientSet.size,
    };
  }, [drugs]);

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    return drugs.filter((drug) => {
      if (groupFilter !== "ALL" && drug.therapeutic_group !== groupFilter) {
        return false;
      }
      if (
        visualFilter !== "ALL" &&
        resolveDrugVisual(drug).categoryId !== visualFilter
      ) {
        return false;
      }
      if (reviewFilter !== "ALL" && drug.review_status !== reviewFilter) {
        return false;
      }
      if (!q) return true;

      if (normalizeText(drug.brand_name).includes(q)) return true;
      if (normalizeText(drug.code).includes(q)) return true;
      if (normalizeText(drug.therapeutic_group).includes(q)) return true;
      if (normalizeText(drug.indications ?? "").includes(q)) return true;

      return drug.ingredients.some(
        (ing) =>
          normalizeText(ing.name).includes(q) ||
          normalizeText(ing.code).includes(q),
      );
    });
  }, [drugs, query, groupFilter, visualFilter, reviewFilter]);

  const detailBase = mode === "CLINIC" ? "/dashboard/drugs" : "/drugs";

  return (
    <div className="space-y-6">
      {/* Tiêu đề & thống kê */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-surface-highlight px-3 py-1 text-xs font-semibold text-primary-accessible">
            <BookOpen className="h-3.5 w-3.5" aria-hidden />
            <span>Dược thư tra cứu nhanh · Bản 1</span>
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
            Tra cứu thuốc &amp; hoạt chất
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Tìm nhanh theo <strong>tên biệt dược</strong> hoặc{" "}
            <strong>hoạt chất</strong> để xem liều dùng khuyến cáo, chống chỉ
            định, tương tác thuốc và nguồn tham chiếu.
          </p>
        </div>

        {mode === "CLINIC" ? (
          <Link href="/dashboard/prescribe" className="btn-primary shrink-0 text-sm">
            <FilePlus2 className="h-4 w-4" aria-hidden />
            Quay lại Kê đơn
          </Link>
        ) : (
          <Link href="/" className="btn-outline shrink-0 text-sm">
            Về trang chủ
          </Link>
        )}
      </div>

      {/* Ghi chú thẩm định dược sĩ */}
      <div className="flex items-start gap-3 rounded-xl border border-border-accent bg-surface-highlight px-4 py-3 text-xs text-ink">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-accessible" aria-hidden />
        <p className="leading-5">
          Dữ liệu thuốc phục vụ tra cứu nhanh từ{" "}
          <strong>Dược thư Quốc gia Việt Nam (Bộ Y tế)</strong> và{" "}
          <strong>tờ HDSD Cục Quản lý Dược phê duyệt</strong>. Các thuốc có nhãn{" "}
          <strong className="text-warning-fg">Chờ dược sĩ kiểm tra lại</strong>{" "}
          cần dược sĩ phụ trách chuyên môn rà soát xác nhận trước khi áp dụng rộng rãi.
        </p>
      </div>

      {/* Ô KPI tóm tắt */}
      <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
        <div className="bg-surface-highlight p-4">
          <p className="text-xs font-medium text-ink-muted">Tổng thuốc tra cứu</p>
          <p className="stat-num mt-1 text-2xl font-bold text-primary-accessible">
            {formatNumberVi(stats.total)}
          </p>
        </div>
        <div className="bg-bg p-4">
          <p className="text-xs font-medium text-ink-muted">Hoạt chất gốc</p>
          <p className="stat-num mt-1 text-2xl font-bold text-ink">
            {formatNumberVi(stats.ingredientsCount)}
          </p>
        </div>
        <div className="bg-bg p-4">
          <p className="text-xs font-medium text-ink-muted">Dược sĩ đã duyệt</p>
          <p className="stat-num mt-1 text-2xl font-bold text-safe-fg">
            {formatNumberVi(stats.verified)}
          </p>
        </div>
        <div className="bg-bg p-4">
          <p className="text-xs font-medium text-ink-muted">Chờ dược sĩ kiểm tra</p>
          <p className="stat-num mt-1 text-2xl font-bold text-warning-fg">
            {formatNumberVi(stats.pending)}
          </p>
        </div>
      </div>

      {/* Bộ nhận diện trực quan theo hình ảnh các loại thuốc (dạng bào chế) */}
      <section aria-label="Phân loại trực quan theo dạng thuốc" className="card bg-bg p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-ink">
              Hình ảnh nhận diện các loại thuốc (dạng bào chế)
            </h2>
            <p className="text-xs text-ink-muted">
              Bấm vào từng dạng thuốc để lọc nhanh và xem lưu ý cách sử dụng trực quan
            </p>
          </div>
          {visualFilter !== "ALL" ? (
            <button
              type="button"
              onClick={() => setVisualFilter("ALL")}
              className="rounded-md border border-border-accent bg-surface-highlight px-2.5 py-1 text-xs font-semibold text-primary-accessible hover:bg-accent"
            >
              Xem tất cả dạng thuốc ({drugs.length})
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
          {DRUG_VISUAL_CATEGORY_LIST.map((cat) => {
            const count = visualCounts[cat.categoryId] ?? 0;
            const isSelected = visualFilter === cat.categoryId;
            return (
              <button
                key={cat.categoryId}
                type="button"
                onClick={() =>
                  setVisualFilter((prev) =>
                    prev === cat.categoryId ? "ALL" : cat.categoryId,
                  )
                }
                aria-pressed={isSelected}
                className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                  isSelected
                    ? "border-primary bg-surface-highlight ring-2 ring-primary/25"
                    : "border-border bg-bg hover:border-border-accent hover:bg-surface-highlight/50"
                }`}
              >
                <div className="relative aspect-[16/11] w-full overflow-hidden bg-surface-highlight">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={cat.imageSrc}
                    alt={cat.imageAlt}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  <span className="absolute right-1.5 top-1.5 rounded-full border border-border bg-white/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink">
                    {count}
                  </span>
                </div>
                <div className="flex flex-1 flex-col justify-between p-2">
                  <p className="line-clamp-2 text-[11px] font-bold leading-snug text-ink">
                    {cat.categoryLabel}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Thanh tìm kiếm & bộ lọc */}
      <div className="card space-y-3 bg-bg p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo tên thuốc hoặc hoạt chất (VD: Panadol, Paracetamol, Amoxicillin, Losartan)..."
              className="input-field pl-9"
              aria-label="Tìm kiếm theo tên thuốc hoặc hoạt chất"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Lọc theo nhóm dược lý"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="input-field"
            >
              <option value="ALL">Tất cả nhóm thuốc ({groups.length})</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Lọc theo trạng thái dược sĩ kiểm tra"
              value={reviewFilter}
              onChange={(e) =>
                setReviewFilter(
                  e.target.value as "ALL" | "VERIFIED" | "PENDING_REVIEW",
                )
              }
              className="input-field"
            >
              <option value="ALL">Mọi trạng thái kiểm tra</option>
              <option value="VERIFIED">Đã được dược sĩ kiểm tra</option>
              <option value="PENDING_REVIEW">Chờ dược sĩ kiểm tra lại</option>
            </select>
          </div>
        </div>

        <p className="text-xs text-ink-muted">
          Hiển thị <strong className="text-ink">{filtered.length}</strong> /{" "}
          {drugs.length} thuốc phù hợp
        </p>
      </div>

      {/* Lưới danh sách thuốc */}
      {filtered.length === 0 ? (
        <div className="card flex flex-col items-center justify-center bg-bg px-6 py-14 text-center">
          <Pill className="h-9 w-9 text-ink-muted" aria-hidden />
          <p className="mt-3 text-sm font-bold text-ink">
            Không tìm thấy thuốc hoặc hoạt chất phù hợp
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Thử từ khóa khác (không cần dấu tiếng Việt) hoặc bỏ bộ lọc nhóm thuốc.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((drug) => {
            const isVerified = drug.review_status === "VERIFIED";
            const visual = resolveDrugVisual(drug);
            return (
              <article
                key={drug.id}
                className="card flex flex-col justify-between overflow-hidden"
              >
                {/* Khung hình ảnh minh họa loại thuốc */}
                <Link
                  href={`${detailBase}/${encodeURIComponent(drug.code)}`}
                  className="group relative block h-36 w-full overflow-hidden border-b border-border bg-surface-highlight"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={visual.imageSrc}
                    alt={`${drug.brand_name} — ${visual.imageAlt}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  <span className="absolute left-3 top-2.5 rounded-md border border-border bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-ink shadow-xs">
                    {visual.variantLabel}
                  </span>
                  <span className="absolute bottom-2 left-3 right-3 truncate rounded bg-white/90 px-2 py-0.5 text-[11px] font-medium text-ink-muted backdrop-blur-xs">
                    {visual.usageHint}
                  </span>
                </Link>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-block rounded bg-bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-muted border border-border">
                          {drug.therapeutic_group}
                        </span>
                        <h2 className="mt-2 text-base font-bold leading-snug text-ink">
                          <Link
                            href={`${detailBase}/${encodeURIComponent(drug.code)}`}
                            className="hover:text-primary-accessible"
                          >
                            {drug.brand_name}
                          </Link>
                        </h2>
                        <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                          {drug.code} · {drug.dosage_form ?? "Viên"}
                        </p>
                      </div>
                    </div>

                    {/* Danh sách hoạt chất */}
                    <div className="rounded-md border border-border bg-bg-subtle/70 p-2.5 text-xs">
                      <p className="font-semibold text-ink-muted">Hoạt chất:</p>
                      <p className="mt-0.5 font-medium text-ink">
                        {drug.ingredients.length > 0
                          ? drug.ingredients
                              .map((i) => `${i.name} (${i.amount_mg} mg)`)
                              .join(" + ")
                          : "Chưa cập nhật"}
                      </p>
                    </div>

                    {/* Nhãn trạng thái */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isVerified ? (
                        <span className="badge badge-safe">
                          <CheckCircle2 className="h-3 w-3" aria-hidden />
                          Dược sĩ đã duyệt
                        </span>
                      ) : (
                        <span className="badge badge-warning">
                          <Clock className="h-3 w-3" aria-hidden />
                          Chờ dược sĩ kiểm tra
                        </span>
                      )}

                      {drug.interactions_count > 0 ? (
                        <span className="badge border-border bg-bg text-ink-muted">
                          <AlertTriangle className="h-3 w-3 text-warning-fg" aria-hidden />
                          {drug.interactions_count} tương tác cần lưu ý
                        </span>
                      ) : null}
                    </div>

                    <p className="line-clamp-2 text-xs leading-5 text-ink-muted">
                      {drug.indications ?? "Xem trang chi tiết để biết đầy đủ chỉ định và cách dùng."}
                    </p>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-border pt-3">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>{mealLabel(drug.meal_timing)}</span>
                      {mode === "CLINIC" && drug.available_stock !== null ? (
                        <span className="font-mono font-semibold text-ink">
                          Tồn: {formatNumberVi(drug.available_stock)} {drug.unit}
                        </span>
                      ) : (
                        <span className="font-mono font-medium text-ink">
                          {formatVnd(drug.unit_price)}/{drug.unit}
                        </span>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <Link
                        href={`${detailBase}/${encodeURIComponent(drug.code)}`}
                        className="btn-outline flex-1 min-h-[38px] px-3 py-1.5 text-xs"
                      >
                        Xem chi tiết
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </Link>

                      {mode === "CLINIC" ? (
                        <Link
                          href={`/dashboard/prescribe?drugCode=${encodeURIComponent(drug.code)}`}
                          className="btn-primary min-h-[38px] px-3 py-1.5 text-xs"
                        >
                          Kê ngay
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
