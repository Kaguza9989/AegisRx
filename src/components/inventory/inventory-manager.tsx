"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lock,
  PackagePlus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import { formatDateVi, formatNumberVi, formatVnd } from "@/lib/format-vi";
import type { Drug, InventoryBatch } from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";
import { createBatchSchema } from "@/lib/validations/inventory";

type QuickFilter = "ALL" | "NEAR_EXPIRY" | "EXPIRED";

interface InventoryManagerProps {
  initialDrugs: Drug[];
  initialBatches: InventoryBatch[];
  todayStr: string;
  isClinicVerified: boolean;
  dbError?: string;
}

interface BatchWithStatus extends InventoryBatch {
  daysLeft: number;
  status: "EXPIRED" | "NEAR_EXPIRY" | "GOOD" | "EMPTY";
  fefoRank: number | null;
}

interface DrugInventoryGroup {
  drug: Drug;
  batches: BatchWithStatus[];
  validStockQty: number;
  nearExpiryBatchCount: number;
  expiredBatchCount: number;
  totalBatchCount: number;
}

function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function diffDaysFromToday(expiryDateStr: string, todayStr: string): number {
  const expMs = Date.parse(`${expiryDateStr}T00:00:00Z`);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  return Math.round((expMs - todayMs) / (1000 * 60 * 60 * 24));
}

export function InventoryManager({
  initialDrugs,
  initialBatches,
  todayStr,
  isClinicVerified,
  dbError,
}: InventoryManagerProps) {
  const router = useRouter();
  const [deductingBatchId, setDeductingBatchId] = useState<string | null>(null);
  const [deductError, setDeductError] = useState<string | null>(null);

  const [batches, setBatches] = useState<InventoryBatch[]>(initialBatches);
  const [searchQuery, setSearchQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("ALL");
  const [expandedDrugIds, setExpandedDrugIds] = useState<Record<string, boolean>>(
    () => {
      // Mặc định mở sẵn 1–2 thuốc đầu có lô để người dùng thấy ngay lô FEFO
      const init: Record<string, boolean> = {};
      for (const batch of initialBatches) {
        if (Object.keys(init).length >= 2) break;
        init[batch.drug_id] = true;
      }
      return init;
    },
  );

  // Modal Nhập lô thuốc mới
  const [modalOpen, setModalOpen] = useState(false);
  const [drugId, setDrugId] = useState<string>(initialDrugs[0]?.id ?? "");
  const [batchNumber, setBatchNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [quantity, setQuantity] = useState("100");
  const [costPrice, setCostPrice] = useState(() => {
    const first = initialDrugs[0];
    return first
      ? String(Math.max(500, Math.round(Number(first.unit_price) * 0.7)))
      : "1000";
  });
  const [costEditedManually, setCostEditedManually] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const groupedDrugs = useMemo<DrugInventoryGroup[]>(() => {
    const batchesByDrug = new Map<string, InventoryBatch[]>();
    for (const batch of batches) {
      const list = batchesByDrug.get(batch.drug_id) ?? [];
      list.push(batch);
      batchesByDrug.set(batch.drug_id, list);
    }

    const groups: DrugInventoryGroup[] = initialDrugs.map((drug) => {
      const rawList = [...(batchesByDrug.get(drug.id) ?? [])].sort((a, b) =>
        a.expiry_date.localeCompare(b.expiry_date),
      );

      let validStockQty = 0;
      let nearExpiryBatchCount = 0;
      let expiredBatchCount = 0;
      let fefoCounter = 0;

      const enriched: BatchWithStatus[] = rawList.map((b) => {
        const daysLeft = diffDaysFromToday(b.expiry_date, todayStr);
        const hasStock = b.quantity_remaining > 0;

        let status: BatchWithStatus["status"] = "GOOD";
        let fefoRank: number | null = null;

        if (!hasStock) {
          status = "EMPTY";
        } else if (daysLeft < 0) {
          status = "EXPIRED";
          expiredBatchCount += 1;
        } else {
          validStockQty += b.quantity_remaining;
          fefoCounter += 1;
          fefoRank = fefoCounter;
          if (daysLeft < 30) {
            status = "NEAR_EXPIRY";
            nearExpiryBatchCount += 1;
          } else {
            status = "GOOD";
          }
        }

        return {
          ...b,
          daysLeft,
          status,
          fefoRank,
        };
      });

      return {
        drug,
        batches: enriched,
        validStockQty,
        nearExpiryBatchCount,
        expiredBatchCount,
        totalBatchCount: enriched.length,
      };
    });

    // Ưu tiên thuốc có lô kho hiển thị trước, sau đó sắp xếp theo tên thương mại
    return groups.sort((a, b) => {
      const aHas = a.totalBatchCount > 0 ? 0 : 1;
      const bHas = b.totalBatchCount > 0 ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return a.drug.brand_name.localeCompare(b.drug.brand_name, "vi");
    });
  }, [batches, initialDrugs, todayStr]);

  const summaryStats = useMemo(() => {
    let totalValidUnits = 0;
    let totalNearExpiryBatches = 0;
    let totalExpiredBatches = 0;
    let totalValidValue = 0;

    for (const group of groupedDrugs) {
      totalValidUnits += group.validStockQty;
      totalNearExpiryBatches += group.nearExpiryBatchCount;
      totalExpiredBatches += group.expiredBatchCount;
      for (const batch of group.batches) {
        if (batch.daysLeft >= 0 && batch.quantity_remaining > 0) {
          totalValidValue +=
            Number(batch.quantity_remaining) * Number(batch.cost_price);
        }
      }
    }

    return {
      totalDrugs: groupedDrugs.length,
      totalValidUnits,
      totalNearExpiryBatches,
      totalExpiredBatches,
      totalValidValue,
    };
  }, [groupedDrugs]);

  const normalizedQuery = normalizeSearchText(searchQuery);

  const filteredGroups = useMemo(() => {
    return groupedDrugs.filter((group) => {
      if (quickFilter === "NEAR_EXPIRY" && group.nearExpiryBatchCount === 0) {
        return false;
      }
      if (quickFilter === "EXPIRED" && group.expiredBatchCount === 0) {
        return false;
      }

      if (!normalizedQuery) return true;

      const drugNameMatch = normalizeSearchText(group.drug.brand_name).includes(
        normalizedQuery,
      );
      const drugCodeMatch = normalizeSearchText(group.drug.code).includes(
        normalizedQuery,
      );
      const batchMatch = group.batches.some((b) =>
        normalizeSearchText(b.batch_number).includes(normalizedQuery),
      );

      return drugNameMatch || drugCodeMatch || batchMatch;
    });
  }, [groupedDrugs, quickFilter, normalizedQuery]);

  function toggleExpand(id: string) {
    setExpandedDrugIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function openCreateModal(preselectedDrugId?: string) {
    const targetDrugId = preselectedDrugId ?? initialDrugs[0]?.id ?? "";
    const targetDrug = initialDrugs.find((d) => d.id === targetDrugId);
    setDrugId(targetDrugId);
    setBatchNumber("");
    setExpiryDate("");
    setQuantity("100");
    setCostPrice(
      targetDrug
        ? String(
            Math.max(500, Math.round(Number(targetDrug.unit_price) * 0.7)),
          )
        : "1000",
    );
    setCostEditedManually(false);
    setFieldErrors({});
    setSubmitError(null);
    setModalOpen(true);
  }

  function handleSelectModalDrug(newDrugId: string) {
    setDrugId(newDrugId);
    if (!costEditedManually) {
      const targetDrug = initialDrugs.find((d) => d.id === newDrugId);
      if (targetDrug) {
        setCostPrice(
          String(
            Math.max(500, Math.round(Number(targetDrug.unit_price) * 0.7)),
          ),
        );
      }
    }
  }

  async function handleCreateBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const parsed = createBatchSchema.safeParse({
      drug_id: drugId,
      batch_number: batchNumber,
      expiry_date: expiryDate,
      quantity,
      cost_price: costPrice,
    });

    if (!parsed.success) {
      setFieldErrors(zodIssuesToFieldErrors(parsed.error.issues));
      setSubmitError("Vui lòng kiểm tra lại các thông tin nhập lô bên dưới.");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response.json()) as {
        data?: InventoryBatch;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!response.ok || !payload.data) {
        if (payload.fieldErrors) {
          setFieldErrors(payload.fieldErrors);
        }
        setSubmitError(payload.error ?? "Không thể nhập lô thuốc mới.");
        return;
      }

      const createdBatch = payload.data;
      setBatches((prev) => [...prev, createdBatch]);
      setExpandedDrugIds((prev) => ({
        ...prev,
        [createdBatch.drug_id]: true,
      }));
      setModalOpen(false);
      setSuccessBanner(
        `Đã nhập thành công lô ${createdBatch.batch_number} (${createdBatch.quantity_initial} đơn vị) và lưu vào lịch sử đối soát.`,
      );
      router.refresh();
    } catch {
      setSubmitError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleQuickDeduct = async (batch: BatchWithStatus) => {
    if (!isClinicVerified || batch.status === "EXPIRED" || batch.quantity_remaining < 1) {
      return;
    }
    setDeductingBatchId(batch.id);
    setDeductError(null);
    setSuccessBanner(null);
    try {
      const res = await fetch("/api/inventory/deduct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch_id: batch.id, qty: 1 }),
      });
      const payload = (await res.json()) as {
        data?: InventoryBatch;
        error?: string;
      };
      if (!res.ok || !payload.data) {
        setDeductError(payload.error ?? "Không thể xuất kho lô thuốc.");
      } else {
        setBatches((prev) =>
          prev.map((b) => (b.id === batch.id ? payload.data! : b)),
        );
        setSuccessBanner(
          `Đã xuất 1 đơn vị từ lô ${batch.batch_number}. Số lượng còn lại: ${payload.data.quantity_remaining}.`,
        );
        router.refresh();
      }
    } catch {
      setDeductError("Lỗi kết nối khi xuất kho.");
    } finally {
      setDeductingBatchId(null);
    }
  };

  const modalExpiryDaysLeft =
    expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(expiryDate)
      ? diffDaysFromToday(expiryDate, todayStr)
      : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Kho thuốc
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Quản lý từng lô thuốc theo hạn sử dụng. Hệ thống tự động ưu tiên lô
            sắp hết hạn xuất trước và khóa lô đã quá hạn.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          disabled={initialDrugs.length === 0 || Boolean(dbError)}
          className="btn-primary shrink-0 px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
        >
          <PackagePlus className="h-4 w-4" aria-hidden />
          Nhập lô thuốc mới
        </button>
      </div>

      {!isClinicVerified ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-[#fecaca] bg-critical-bg p-4 text-sm text-critical-fg sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div>
              <p className="font-bold">
                Đang khóa xuất kho — Cơ sở chờ xác minh giấy phép
              </p>
              <p className="mt-0.5 text-xs">
                Vui lòng hoàn tất xác minh giấy phép hoạt động tại trang Hồ sơ
                pháp lý &amp; Bác sĩ để mở khóa xuất thuốc.
              </p>
            </div>
          </div>
          <Link
            href="/clinic-profile"
            className="shrink-0 rounded-md border border-[#fecaca] bg-bg px-3.5 py-2 text-xs font-bold text-critical-fg hover:bg-bg-subtle"
          >
            Mở Hồ sơ pháp lý
          </Link>
        </div>
      ) : null}

      {deductError ? (
        <div
          role="alert"
          className="rounded-lg border border-[#fecaca] bg-critical-bg px-4 py-3 text-xs font-semibold text-critical-fg"
        >
          {deductError}
        </div>
      ) : null}

      {dbError ? (
        <div
          role="alert"
          className="rounded-xl border border-critical-fg/25 bg-critical-bg p-4 text-sm text-critical-fg"
        >
          <p className="font-bold">Chưa thể kết nối dữ liệu kho Supabase</p>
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

      {/* Thống kê tổng quan kho dạng lưới phẳng 1px */}
      <div className="overflow-hidden rounded-lg border border-border bg-border grid gap-px sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-surface-highlight p-5">
          <p className="text-xs font-medium text-ink-muted">
            Tổng tồn còn hạn
          </p>
          <p className="stat-num mt-2 text-3xl font-bold text-primary">
            {formatNumberVi(summaryStats.totalValidUnits)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Đơn vị dùng được trên {summaryStats.totalDrugs} loại thuốc
          </p>
        </div>

        <div className="bg-bg p-5">
          <p className="text-xs font-medium text-ink-muted">
            Giá trị tồn còn hạn
          </p>
          <p className="stat-num mt-2 font-mono text-2xl font-bold text-ink">
            {formatVnd(summaryStats.totalValidValue)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Tính theo giá nhập của lô còn hạn
          </p>
        </div>

        <div className="bg-bg p-5">
          <p className="text-xs font-medium text-ink-muted">
            Lô sắp hết hạn (30 ngày)
          </p>
          <p className="stat-num mt-2 text-3xl font-bold text-warning-fg">
            {formatNumberVi(summaryStats.totalNearExpiryBatches)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Sẽ được tự động ưu tiên xuất trước
          </p>
        </div>

        <div className="bg-bg p-5">
          <p className="text-xs font-medium text-ink-muted">
            Lô hết hạn đã khóa
          </p>
          <p className="stat-num mt-2 text-3xl font-bold text-critical-fg">
            {formatNumberVi(summaryStats.totalExpiredBatches)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Đã chặn xuất nhầm cho người bệnh
          </p>
        </div>
      </div>

      {/* Thanh tìm kiếm & bộ lọc nhanh */}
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
            placeholder="Tìm theo tên thuốc, mã thuốc hoặc số lô..."
            className="w-full rounded-lg border border-border bg-bg-subtle py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted/70 focus:border-primary focus:bg-bg focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setQuickFilter("ALL")}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              quickFilter === "ALL"
                ? "border-border-accent bg-accent text-primary"
                : "border-border bg-bg text-ink-muted hover:bg-bg-subtle hover:text-ink"
            }`}
          >
            Tất cả ({groupedDrugs.length})
          </button>
          <button
            type="button"
            onClick={() => setQuickFilter("NEAR_EXPIRY")}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              quickFilter === "NEAR_EXPIRY"
                ? "border-warning-fg/30 bg-warning-bg text-warning-fg"
                : "border-border bg-bg text-ink-muted hover:bg-bg-subtle hover:text-ink"
            }`}
          >
            Sắp hết hạn (&lt;30 ngày)
          </button>
          <button
            type="button"
            onClick={() => setQuickFilter("EXPIRED")}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              quickFilter === "EXPIRED"
                ? "border-critical-fg/30 bg-critical-bg text-critical-fg"
                : "border-border bg-bg text-ink-muted hover:bg-bg-subtle hover:text-ink"
            }`}
          >
            Đã hết hạn
          </button>
        </div>
      </div>

      {/* Danh sách thuốc gom theo tồn kho FEFO */}
      {filteredGroups.length === 0 ? (
        <div className="card flex flex-col items-center justify-center bg-bg px-6 py-14 text-center">
          <Boxes className="h-9 w-9 text-ink-muted" aria-hidden />
          <p className="mt-3 text-sm font-bold text-ink">
            Không tìm thấy thuốc hoặc lô phù hợp
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Hãy thử từ khóa khác hoặc chuyển bộ lọc về &ldquo;Tất cả&rdquo;.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGroups.map((group) => {
            const hasBatchSearchMatch =
              normalizedQuery.length > 0 &&
              group.batches.some((b) =>
                normalizeSearchText(b.batch_number).includes(normalizedQuery),
              );
            const isExpanded =
              Boolean(expandedDrugIds[group.drug.id]) || hasBatchSearchMatch;

            return (
              <div
                key={group.drug.id}
                className="card overflow-hidden bg-bg transition-colors"
              >
                {/* Hàng tổng hợp theo thuốc */}
                <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <button
                    type="button"
                    onClick={() => toggleExpand(group.drug.id)}
                    className="flex flex-1 items-start gap-3 text-left"
                    aria-expanded={isExpanded}
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-bg-subtle text-ink-muted">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4" aria-hidden />
                      ) : (
                        <ChevronRight className="h-4 w-4" aria-hidden />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink">
                          {group.drug.brand_name}
                        </span>
                        <span className="rounded border border-border bg-bg-subtle px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                          {group.drug.code}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {group.drug.dosage_form ?? "Dạng bào chế chuẩn"} · Đơn
                        vị: {group.drug.unit} · Đơn giá bán:{" "}
                        <span className="font-mono font-medium text-ink">
                          {formatVnd(Number(group.drug.unit_price))}
                        </span>
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <div className="rounded-md border border-border bg-bg-subtle px-3 py-1.5 text-right">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                        Tồn còn hạn
                      </p>
                      <p className="stat-num font-mono text-sm font-bold text-ink">
                        {formatNumberVi(group.validStockQty)}{" "}
                        <span className="text-xs font-normal text-ink-muted">
                          {group.drug.unit}
                        </span>
                      </p>
                    </div>

                    {group.nearExpiryBatchCount > 0 ? (
                      <span className="badge badge-warning">
                        <AlertTriangle className="h-3 w-3" aria-hidden />
                        Cần lưu ý · {group.nearExpiryBatchCount} lô
                      </span>
                    ) : null}

                    {group.expiredBatchCount > 0 ? (
                      <span className="badge badge-critical">
                        <Lock className="h-3 w-3" aria-hidden />
                        Đã chặn · {group.expiredBatchCount} lô
                      </span>
                    ) : null}

                    {group.nearExpiryBatchCount === 0 &&
                    group.expiredBatchCount === 0 &&
                    group.validStockQty > 0 ? (
                      <span className="badge badge-safe">
                        <ShieldCheck className="h-3 w-3" aria-hidden />
                        An toàn
                      </span>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => openCreateModal(group.drug.id)}
                      className="rounded-lg border border-border-accent bg-accent/55 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-accent"
                    >
                      + Nhập lô
                    </button>
                  </div>
                </div>

                {/* Bảng chi tiết từng lô (khi mở rộng) */}
                {isExpanded ? (
                  <div className="border-t border-border bg-bg-subtle/60">
                    {group.batches.length === 0 ? (
                      <div className="px-5 py-6 text-center text-xs text-ink-muted">
                        Chưa có lô nào trong kho cho mặt hàng này. Nhấn{" "}
                        <button
                          type="button"
                          onClick={() => openCreateModal(group.drug.id)}
                          className="font-semibold text-primary underline"
                        >
                          Nhập lô mới
                        </button>{" "}
                        để thêm tồn kho.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-border bg-bg-subtle text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                              <th className="px-4 py-2.5">Thứ tự xuất trước</th>
                              <th className="px-4 py-2.5">Mã lô</th>
                              <th className="px-4 py-2.5">Hạn sử dụng</th>
                              <th className="px-4 py-2.5">Còn lại / Nhập vào</th>
                              <th className="px-4 py-2.5 text-right">
                                Giá nhập
                              </th>
                              <th className="px-4 py-2.5">Trạng thái lô</th>
                              <th className="px-4 py-2.5 text-right">Xuất lẻ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border bg-bg">
                            {group.batches.map((batch) => {
                              const pct =
                                batch.quantity_initial > 0
                                  ? Math.max(
                                      0,
                                      Math.min(
                                        100,
                                        Math.round(
                                          (batch.quantity_remaining /
                                            batch.quantity_initial) *
                                            100,
                                        ),
                                      ),
                                    )
                                  : 0;

                              return (
                                <tr
                                  key={batch.id}
                                  className={
                                    batch.status === "EXPIRED"
                                      ? "bg-critical-bg/25"
                                      : "hover:bg-bg-subtle/60"
                                  }
                                >
                                  <td className="px-4 py-3 font-mono">
                                    {batch.status === "EXPIRED" ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-critical-fg">
                                        <Lock
                                          className="h-3 w-3"
                                          aria-hidden
                                        />
                                        Khóa xuất
                                      </span>
                                    ) : batch.fefoRank === 1 ? (
                                      <span className="rounded bg-accent px-2 py-0.5 font-semibold text-primary">
                                        Ưu tiên #1
                                      </span>
                                    ) : batch.fefoRank ? (
                                      <span className="text-ink-muted">
                                        Thứ tự #{batch.fefoRank}
                                      </span>
                                    ) : (
                                      <span className="text-ink-muted">
                                        Đã xuất hết
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 font-mono font-semibold text-ink">
                                    {batch.batch_number}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className="font-mono font-medium text-ink">
                                      {formatDateVi(batch.expiry_date)}
                                    </span>
                                    <span className="ml-2 text-ink-muted">
                                      (
                                      {batch.daysLeft < 0
                                        ? `quá hạn ${Math.abs(batch.daysLeft)} ngày`
                                        : `còn ${batch.daysLeft} ngày`}
                                      )
                                    </span>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center gap-2.5">
                                      <span className="font-mono font-semibold text-ink">
                                        {batch.quantity_remaining} /{" "}
                                        {batch.quantity_initial}
                                      </span>
                                      <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-border sm:block">
                                        <div
                                          className={`h-full rounded-full ${
                                            batch.status === "EXPIRED"
                                              ? "bg-critical-fg"
                                              : batch.status === "NEAR_EXPIRY"
                                                ? "bg-warning-fg"
                                                : "bg-primary"
                                          }`}
                                          style={{ width: `${pct}%` }}
                                        />
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono text-ink">
                                    {formatVnd(Number(batch.cost_price))}
                                  </td>
                                  <td className="px-4 py-3">
                                    {batch.status === "EXPIRED" ? (
                                      <span className="badge badge-critical">
                                        Đã chặn · Hết hạn
                                      </span>
                                    ) : batch.status === "NEAR_EXPIRY" ? (
                                      <span className="badge badge-warning">
                                        Cần lưu ý · Cận hạn
                                      </span>
                                    ) : batch.status === "EMPTY" ? (
                                      <span className="badge border border-border bg-bg-subtle text-ink-muted">
                                        Hết hàng
                                      </span>
                                    ) : (
                                      <span className="badge badge-safe">
                                        An toàn
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <button
                                      type="button"
                                      disabled={
                                        !isClinicVerified ||
                                        batch.status === "EXPIRED" ||
                                        batch.status === "EMPTY" ||
                                        deductingBatchId === batch.id
                                      }
                                      onClick={() => handleQuickDeduct(batch)}
                                      className="rounded-md border border-border bg-bg px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
                                    >
                                      {deductingBatchId === batch.id
                                        ? "Đang xuất..."
                                        : "Xuất kho (-1)"}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Nhập lô thuốc mới */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-batch-title"
        >
          <div className="card w-full max-w-lg border-border bg-bg p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <h2
                  id="create-batch-title"
                  className="text-lg font-bold text-ink"
                >
                  Nhập lô thuốc mới vào kho
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Mọi lần nhập lô đều được ghi lại trong lịch sử đối soát.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-bg-subtle hover:text-ink"
                aria-label="Đóng cửa sổ nhập lô"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            {submitError ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-critical-fg/20 bg-critical-bg px-3.5 py-2.5 text-xs text-critical-fg"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{submitError}</span>
              </div>
            ) : null}

            <form
              onSubmit={handleCreateBatch}
              noValidate
              className="mt-4 space-y-4"
            >
              <div>
                <label
                  htmlFor="batch-drug"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Chọn thuốc trong danh mục <span className="text-critical-fg">*</span>
                </label>
                <select
                  id="batch-drug"
                  value={drugId}
                  onChange={(e) => handleSelectModalDrug(e.target.value)}
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
                >
                  {initialDrugs.map((drug) => (
                    <option key={drug.id} value={drug.id}>
                      {drug.brand_name} ({drug.code} · {drug.unit})
                    </option>
                  ))}
                </select>
                {fieldErrors.drug_id ? (
                  <p className="mt-1 text-xs font-medium text-critical-fg">
                    {fieldErrors.drug_id}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="batch-number"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Mã lô sản xuất <span className="text-critical-fg">*</span>
                  </label>
                  <input
                    id="batch-number"
                    type="text"
                    value={batchNumber}
                    onChange={(e) =>
                      setBatchNumber(e.target.value.toUpperCase())
                    }
                    placeholder="VD: LOT-2026-A1"
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
                  />
                  {fieldErrors.batch_number ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {fieldErrors.batch_number}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="batch-expiry"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Hạn sử dụng <span className="text-critical-fg">*</span>
                  </label>
                  <input
                    id="batch-expiry"
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                  />
                  {fieldErrors.expiry_date ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {fieldErrors.expiry_date}
                    </p>
                  ) : null}
                </div>
              </div>

              {modalExpiryDaysLeft !== null && modalExpiryDaysLeft < 0 ? (
                <div className="rounded-lg border border-critical-fg/20 bg-critical-bg px-3 py-2 text-xs text-critical-fg">
                  Lưu ý: Hạn sử dụng đã qua ({Math.abs(modalExpiryDaysLeft)}{" "}
                  ngày trước). Lô này sẽ được gắn nhãn <strong>Đã chặn</strong>{" "}
                  và không thể xuất cho người bệnh.
                </div>
              ) : modalExpiryDaysLeft !== null && modalExpiryDaysLeft < 30 ? (
                <div className="rounded-lg border border-warning-fg/20 bg-warning-bg px-3 py-2 text-xs text-warning-fg">
                  Lưu ý: Lô này sắp hết hạn (còn {modalExpiryDaysLeft} ngày), sẽ
                  được ưu tiên xuất trước.
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="batch-qty"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Số lượng nhập <span className="text-critical-fg">*</span>
                  </label>
                  <input
                    id="batch-qty"
                    type="number"
                    min={1}
                    step={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                  />
                  {fieldErrors.quantity ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {fieldErrors.quantity}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="batch-cost"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Giá nhập / đơn vị (VND){" "}
                    <span className="text-critical-fg">*</span>
                  </label>
                  <input
                    id="batch-cost"
                    type="number"
                    min={0}
                    step={100}
                    value={costPrice}
                    onChange={(e) => {
                      setCostEditedManually(true);
                      setCostPrice(e.target.value);
                    }}
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                  />
                  {fieldErrors.cost_price ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {fieldErrors.cost_price}
                    </p>
                  ) : null}
                </div>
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
                  {isSubmitting ? "Đang lưu..." : "Xác nhận nhập lô"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
