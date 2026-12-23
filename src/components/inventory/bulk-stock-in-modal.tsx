"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  PackagePlus,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import type { ScannedInvoiceItem } from "@/app/api/inventory/scan-invoice/route";
import { DrugSearchCombobox } from "@/components/inventory/drug-search-combobox";
import { formatNumberVi, formatVnd } from "@/lib/format-vi";
import {
  addDaysToDateStr,
  computeConvertedStockIn,
  evaluateStockInGuardrails,
  getLatestOrEstimatedUnitCost,
  PACK_SIZE_PRESETS,
  suggestBatchNumber,
  type UnitInputMode,
} from "@/lib/inventory-helpers";
import type { Drug, InventoryBatch } from "@/lib/types";

interface BulkDraftRow {
  rowId: string;
  drugId: string;
  batchNumber: string;
  expiryDate: string;
  mode: UnitInputMode;
  unitQuantity: string;
  unitCostPrice: string;
  packCount: string;
  unitsPerPack: string;
  costPerPack: string;
  costEditedManually: boolean;
  costFromHistory: boolean;
  unmatchedHint: string | null;
  status: "DRAFT" | "SAVING" | "SAVED" | "ERROR";
  saveError: string | null;
}

interface BulkStockInModalProps {
  open: boolean;
  onClose: () => void;
  drugs: Drug[];
  existingBatches: InventoryBatch[];
  ingredientsByDrugId: Record<string, string>;
  todayStr: string;
  onBatchesCreated: (created: InventoryBatch[]) => void;
}

function makeRowId(): string {
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createDraftRow(
  drug: Drug | null,
  existingBatches: InventoryBatch[],
  todayStr: string,
  reservedBatchNumbers: string[],
  overrides?: Partial<BulkDraftRow>,
): BulkDraftRow {
  const costInfo = drug
    ? getLatestOrEstimatedUnitCost(drug, existingBatches)
    : { unitCost: 1000, isFromHistory: false };
  const suggestedBatch = drug
    ? suggestBatchNumber(drug.code, todayStr, reservedBatchNumbers)
    : "";

  return {
    rowId: makeRowId(),
    drugId: drug?.id ?? "",
    batchNumber: suggestedBatch,
    expiryDate: addDaysToDateStr(todayStr, 365),
    mode: "UNIT",
    unitQuantity: "100",
    unitCostPrice: String(costInfo.unitCost),
    packCount: "5",
    unitsPerPack: "30",
    costPerPack: String(costInfo.unitCost * 30),
    costEditedManually: false,
    costFromHistory: costInfo.isFromHistory,
    unmatchedHint: null,
    status: "DRAFT",
    saveError: null,
    ...overrides,
  };
}

export function BulkStockInModal({
  open,
  onClose,
  drugs,
  existingBatches,
  ingredientsByDrugId,
  todayStr,
  onBatchesCreated,
}: BulkStockInModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const submitInFlightRef = useRef(false);

  const [rows, setRows] = useState<BulkDraftRow[]>(() => {
    const firstDrug = drugs[0] ?? null;
    const reserved = existingBatches
      .filter((b) => firstDrug && b.drug_id === firstDrug.id)
      .map((b) => b.batch_number);
    return [createDraftRow(firstDrug, existingBatches, todayStr, reserved)];
  });

  const [scanning, setScanning] = useState(false);
  const [scanBanner, setScanBanner] = useState<{
    tone: "info" | "warning" | "error";
    text: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [submitBanner, setSubmitBanner] = useState<string | null>(null);

  const drugById = useMemo(
    () => new Map(drugs.map((d) => [d.id, d])),
    [drugs],
  );

  const evaluatedRows = useMemo(() => {
    return rows.map((row) => {
      const drug = row.drugId ? (drugById.get(row.drugId) ?? null) : null;
      const converted = computeConvertedStockIn({
        mode: row.mode,
        unitQuantity: row.unitQuantity,
        unitCostPrice: row.unitCostPrice,
        packCount: row.packCount,
        unitsPerPack: row.unitsPerPack,
        costPerPack: row.costPerPack,
      });

      const reservedForCheck: string[] = [];
      if (row.drugId) {
        for (const b of existingBatches) {
          if (b.drug_id === row.drugId) {
            reservedForCheck.push(b.batch_number);
          }
        }
        for (const other of rows) {
          if (
            other.rowId !== row.rowId &&
            other.status !== "SAVED" &&
            other.drugId === row.drugId &&
            other.batchNumber.trim()
          ) {
            reservedForCheck.push(other.batchNumber);
          }
        }
      }

      const guardrails = evaluateStockInGuardrails({
        drug,
        batchNumber: row.batchNumber,
        expiryDate: row.expiryDate,
        converted,
        todayStr,
        duplicateBatchNumbers: reservedForCheck,
      });

      return { row, drug, converted, guardrails };
    });
  }, [drugById, existingBatches, rows, todayStr]);

  const summary = useMemo(() => {
    let unsavedCount = 0;
    let savedCount = 0;
    let totalUnits = 0;
    let totalCost = 0;
    let blockingRowCount = 0;
    let warningRowCount = 0;

    for (const item of evaluatedRows) {
      if (item.row.status === "SAVED") {
        savedCount += 1;
        continue;
      }
      unsavedCount += 1;
      totalUnits += item.converted.totalUnits;
      totalCost += item.converted.lineTotalCost;
      if (!item.guardrails.canSubmit) {
        blockingRowCount += 1;
      }
      if (item.guardrails.warnings.length > 0) {
        warningRowCount += 1;
      }
    }

    return {
      unsavedCount,
      savedCount,
      totalUnits,
      totalCost,
      blockingRowCount,
      warningRowCount,
      canSubmitAll:
        unsavedCount > 0 && blockingRowCount === 0 && !isSubmitting && !scanning,
    };
  }, [evaluatedRows, isSubmitting, scanning]);

  if (!open) {
    return null;
  }

  function getReservedBatchesForDrug(
    drugId: string,
    excludeRowId?: string,
    extraRows?: BulkDraftRow[],
  ): string[] {
    const out: string[] = [];
    for (const b of existingBatches) {
      if (b.drug_id === drugId) out.push(b.batch_number);
    }
    const list = extraRows ?? rows;
    for (const r of list) {
      if (r.rowId !== excludeRowId && r.drugId === drugId && r.batchNumber.trim()) {
        out.push(r.batchNumber);
      }
    }
    return out;
  }

  function handleAddRow() {
    const usedIds = new Set(rows.map((r) => r.drugId));
    const preferredDrug =
      drugs.find((d) => !usedIds.has(d.id)) ?? drugs[0] ?? null;
    const reserved = preferredDrug
      ? getReservedBatchesForDrug(preferredDrug.id)
      : [];
    setRows((prev) => [
      ...prev,
      createDraftRow(preferredDrug, existingBatches, todayStr, reserved),
    ]);
  }

  function handleRemoveRow(rowId: string) {
    setRows((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((r) => r.rowId !== rowId);
    });
  }

  function handleChangeDrug(rowId: string, newDrugId: string) {
    const targetDrug = drugById.get(newDrugId) ?? null;
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        const reserved = targetDrug
          ? getReservedBatchesForDrug(targetDrug.id, rowId, prev)
          : [];
        const costInfo = targetDrug
          ? getLatestOrEstimatedUnitCost(targetDrug, existingBatches)
          : { unitCost: 1000, isFromHistory: false };
        const perPackNum = Math.max(1, Number(r.unitsPerPack) || 30);
        return {
          ...r,
          drugId: newDrugId,
          unmatchedHint: null,
          batchNumber: targetDrug
            ? suggestBatchNumber(targetDrug.code, todayStr, reserved)
            : r.batchNumber,
          unitCostPrice: r.costEditedManually
            ? r.unitCostPrice
            : String(costInfo.unitCost),
          costPerPack: r.costEditedManually
            ? r.costPerPack
            : String(costInfo.unitCost * perPackNum),
          costFromHistory: r.costEditedManually
            ? false
            : costInfo.isFromHistory,
          status: r.status === "ERROR" ? "DRAFT" : r.status,
          saveError: null,
        };
      }),
    );
  }

  function updateRow(rowId: string, patch: Partial<BulkDraftRow>) {
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              ...patch,
              status: r.status === "ERROR" ? "DRAFT" : r.status,
              saveError: null,
            }
          : r,
      ),
    );
  }

  function handleSuggestBatch(rowId: string) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        const targetDrug = drugById.get(r.drugId);
        if (!targetDrug) return r;
        const reserved = getReservedBatchesForDrug(targetDrug.id, rowId, prev);
        return {
          ...r,
          batchNumber: suggestBatchNumber(targetDrug.code, todayStr, reserved),
        };
      }),
    );
  }

  function handleApplySampleInvoice() {
    setSubmitBanner(null);
    const preferredCodes = [
      "AMLOR_5",
      "AUGMENTIN_625",
      "PANADOL_EXTRA",
      "EFFERALGAN_500",
      "LOSEC_20",
      "GLUCOPHAGE_850",
    ];
    const picked: Drug[] = [];
    const seen = new Set<string>();

    for (const code of preferredCodes) {
      if (picked.length >= 3) break;
      const found = drugs.find(
        (d) => d.code.toUpperCase() === code && !seen.has(d.id),
      );
      if (found) {
        picked.push(found);
        seen.add(found.id);
      }
    }

    for (const d of drugs) {
      if (picked.length >= 3) break;
      if (!seen.has(d.id)) {
        picked.push(d);
        seen.add(d.id);
      }
    }

    if (picked.length === 0) return;

    const draftRows: BulkDraftRow[] = [];
    const reservedByDrug = new Map<string, string[]>();
    const reserve = (drugId: string, batchNo: string) => {
      const list = reservedByDrug.get(drugId) ?? [];
      list.push(batchNo);
      reservedByDrug.set(drugId, list);
    };
    const getReserved = (drugId: string) => [
      ...existingBatches
        .filter((b) => b.drug_id === drugId)
        .map((b) => b.batch_number),
      ...(reservedByDrug.get(drugId) ?? []),
    ];

    // Dòng 1: Lô hạn dài an toàn (nhập lẻ)
    const d1 = picked[0];
    const c1 = Math.max(
      500,
      Math.round(Number(d1.unit_price) * 0.65),
    );
    const b1 = suggestBatchNumber(d1.code, todayStr, getReserved(d1.id));
    reserve(d1.id, b1);
    draftRows.push(
      createDraftRow(d1, existingBatches, todayStr, [], {
        batchNumber: b1,
        expiryDate: addDaysToDateStr(todayStr, 420),
        mode: "UNIT",
        unitQuantity: "120",
        unitCostPrice: String(c1),
        costEditedManually: true,
        costFromHistory: false,
      }),
    );

    // Dòng 2: Lô cận hạn (< 30 ngày) để thấy ngay cảnh báo vàng
    if (picked[1]) {
      const d2 = picked[1];
      const c2 = Math.max(
        500,
        Math.round(Number(d2.unit_price) * 0.68),
      );
      const b2 = suggestBatchNumber(d2.code, todayStr, getReserved(d2.id));
      reserve(d2.id, b2);
      draftRows.push(
        createDraftRow(d2, existingBatches, todayStr, [], {
          batchNumber: b2,
          expiryDate: addDaysToDateStr(todayStr, 18),
          mode: "UNIT",
          unitQuantity: "60",
          unitCostPrice: String(c2),
          costEditedManually: true,
          costFromHistory: false,
        }),
      );
    }

    // Dòng 3: Nhập theo Hộp/Vỉ tự quy đổi (5 hộp × 30 đơn vị = 150 đơn vị)
    if (picked[2]) {
      const d3 = picked[2];
      const unitC3 = Math.max(
        500,
        Math.round(Number(d3.unit_price) * 0.7),
      );
      const b3 = suggestBatchNumber(d3.code, todayStr, getReserved(d3.id));
      reserve(d3.id, b3);
      draftRows.push(
        createDraftRow(d3, existingBatches, todayStr, [], {
          batchNumber: b3,
          expiryDate: addDaysToDateStr(todayStr, 300),
          mode: "PACK",
          packCount: "5",
          unitsPerPack: "30",
          costPerPack: String(unitC3 * 30),
          costEditedManually: true,
          costFromHistory: false,
        }),
      );
    }

    setRows(draftRows);
    setScanBanner({
      tone: "info",
      text: "Đã nạp hóa đơn mẫu gồm 3 dòng: 1 lô hạn dài an toàn, 1 lô cận hạn (cảnh báo vàng), và 1 lô nhập theo Hộp tự quy đổi ra đơn vị lẻ. Hãy rà soát rồi bấm \"Xác nhận nhập tất cả\".",
    });
  }

  async function handleScanInvoiceFile(file: File | undefined) {
    if (!file || scanning || isSubmitting) return;
    setScanning(true);
    setScanBanner(null);
    setSubmitBanner(null);

    try {
      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch("/api/inventory/scan-invoice", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        readable?: boolean;
        message?: string;
        error?: string;
        items?: ScannedInvoiceItem[];
      } | null;

      if (!response.ok || !payload) {
        setScanBanner({
          tone: "error",
          text:
            payload?.error ??
            payload?.message ??
            "Không thể quét ảnh hóa đơn lúc này. Dược sĩ vui lòng nhập tay hoặc dùng hóa đơn mẫu.",
        });
        return;
      }

      if (!payload.readable || !payload.items || payload.items.length === 0) {
        setScanBanner({
          tone: "warning",
          text:
            payload.message ??
            "Chưa đọc rõ dữ liệu từ ảnh. Dược sĩ vui lòng chọn thuốc thủ công hoặc dùng hóa đơn mẫu.",
        });
        return;
      }

      const reservedTemp = new Map<string, string[]>();
      const nextRows: BulkDraftRow[] = payload.items.map((item) => {
        const matchedDrug = item.matched_drug_id
          ? (drugById.get(item.matched_drug_id) ?? null)
          : null;
        const baseReserved = matchedDrug
          ? [
              ...existingBatches
                .filter((b) => b.drug_id === matchedDrug.id)
                .map((b) => b.batch_number),
              ...(reservedTemp.get(matchedDrug.id) ?? []),
            ]
          : [];

        const batchNo =
          item.batch_number ||
          (matchedDrug
            ? suggestBatchNumber(matchedDrug.code, todayStr, baseReserved)
            : "");
        if (matchedDrug && batchNo) {
          const list = reservedTemp.get(matchedDrug.id) ?? [];
          list.push(batchNo);
          reservedTemp.set(matchedDrug.id, list);
        }

        const fallbackCost = matchedDrug
          ? getLatestOrEstimatedUnitCost(matchedDrug, existingBatches)
          : { unitCost: 1000, isFromHistory: false };

        const isPack = Boolean(
          item.is_pack && item.pack_count && item.units_per_pack,
        );

        return createDraftRow(matchedDrug, existingBatches, todayStr, [], {
          drugId: matchedDrug?.id ?? "",
          batchNumber: batchNo,
          expiryDate: item.expiry_date || "",
          mode: isPack ? "PACK" : "UNIT",
          unitQuantity:
            item.quantity && item.quantity > 0 ? String(item.quantity) : "100",
          unitCostPrice:
            item.cost_price !== null
              ? String(item.cost_price)
              : String(fallbackCost.unitCost),
          packCount:
            item.pack_count && item.pack_count > 0
              ? String(item.pack_count)
              : "1",
          unitsPerPack:
            item.units_per_pack && item.units_per_pack > 0
              ? String(item.units_per_pack)
              : "10",
          costPerPack:
            item.cost_per_pack !== null
              ? String(item.cost_per_pack)
              : String(
                  fallbackCost.unitCost * (item.units_per_pack ?? 10),
                ),
          costEditedManually:
            item.cost_price !== null || item.cost_per_pack !== null,
          costFromHistory:
            item.cost_price === null &&
            item.cost_per_pack === null &&
            fallbackCost.isFromHistory,
          unmatchedHint: matchedDrug ? null : item.detected_name,
        });
      });

      setRows(nextRows);
      setScanBanner({
        tone: nextRows.some((r) => !r.drugId) ? "warning" : "info",
        text:
          payload.message ??
          "Đã nạp dữ liệu từ ảnh vào phiếu nháp. Vui lòng rà soát trước khi xác nhận nhập.",
      });
    } catch {
      setScanBanner({
        tone: "error",
        text: "Lỗi kết nối khi quét ảnh hóa đơn. Vui lòng nhập tay hoặc dùng hóa đơn mẫu.",
      });
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  }

  async function handleSubmitAll() {
    if (submitInFlightRef.current || !summary.canSubmitAll) {
      return;
    }

    submitInFlightRef.current = true;
    setIsSubmitting(true);
    setSubmitBanner(null);

    const targets = evaluatedRows.filter((item) => item.row.status !== "SAVED");
    const createdBatches: InventoryBatch[] = [];
    let failedCount = 0;

    for (let i = 0; i < targets.length; i += 1) {
      const { row, converted } = targets[i];
      setProgressText(`Đang nhập lô ${i + 1}/${targets.length}...`);
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === row.rowId
            ? { ...r, status: "SAVING", saveError: null }
            : r,
        ),
      );

      try {
        const res = await fetch("/api/inventory", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            drug_id: row.drugId,
            batch_number: row.batchNumber.trim().toUpperCase(),
            expiry_date: row.expiryDate.trim(),
            quantity: converted.totalUnits,
            cost_price: converted.unitCost,
          }),
        });

        const payload = (await res.json().catch(() => null)) as {
          data?: InventoryBatch;
          error?: string;
        } | null;

        if (!res.ok || !payload?.data) {
          failedCount += 1;
          setRows((prev) =>
            prev.map((r) =>
              r.rowId === row.rowId
                ? {
                    ...r,
                    status: "ERROR",
                    saveError: payload?.error ?? "Không thể lưu dòng lô này.",
                  }
                : r,
            ),
          );
        } else {
          createdBatches.push(payload.data);
          setRows((prev) =>
            prev.map((r) =>
              r.rowId === row.rowId
                ? { ...r, status: "SAVED", saveError: null }
                : r,
            ),
          );
        }
      } catch {
        failedCount += 1;
        setRows((prev) =>
          prev.map((r) =>
            r.rowId === row.rowId
              ? {
                  ...r,
                  status: "ERROR",
                  saveError: "Lỗi kết nối máy chủ khi lưu lô này.",
                }
              : r,
          ),
        );
      }
    }

    setProgressText(null);
    setIsSubmitting(false);
    submitInFlightRef.current = false;

    if (createdBatches.length > 0) {
      onBatchesCreated(createdBatches);
    }

    if (failedCount === 0) {
      onClose();
    } else {
      setSubmitBanner(
        `Đã lưu ${createdBatches.length} lô, còn ${failedCount} dòng lỗi cần kiểm tra lại rồi bấm lưu lại (các dòng đã lưu sẽ không bị gửi trùng).`,
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-2 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-stock-in-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-bg shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border bg-white px-5 py-4">
          <div>
            <h2
              id="bulk-stock-in-title"
              className="flex items-center gap-2 text-lg font-bold text-ink"
            >
              <PackagePlus className="h-5 w-5 text-primary-accessible" aria-hidden />
              <span>Phiếu nhập kho nhiều thuốc</span>
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Nhập nhiều lô cùng lúc, quy đổi Hộp/Vỉ sang đơn vị lẻ, quét ảnh hóa
              đơn AI hoặc dùng hóa đơn mẫu 1 chạm.
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Đóng phiếu nhập kho"
            className="rounded-lg p-1.5 text-ink-muted hover:bg-bg-subtle hover:text-ink disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {/* Toolbar AI & Mẫu thử nhanh */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-surface-highlight px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={scanning || isSubmitting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border-accent bg-white px-3 py-1.5 text-xs font-semibold text-primary-accessible transition-colors hover:bg-accent disabled:opacity-60"
            >
              {scanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <Upload className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{scanning ? "Đang quét ảnh..." : "Quét ảnh hóa đơn (AI)"}</span>
            </button>

            <button
              type="button"
              disabled={scanning || isSubmitting}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-bg-subtle disabled:opacity-60"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden />
              <span>Chụp vỏ hộp</span>
            </button>

            <button
              type="button"
              disabled={scanning || isSubmitting || drugs.length === 0}
              onClick={handleApplySampleInvoice}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-primary-accessible/35 bg-primary-accessible px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              <span>Dùng hóa đơn mẫu thử nhanh</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleScanInvoiceFile(e.target.files?.[0])}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleScanInvoiceFile(e.target.files?.[0])}
              className="hidden"
            />
          </div>

          <button
            type="button"
            disabled={isSubmitting || drugs.length === 0}
            onClick={handleAddRow}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-bg-subtle disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            <span>Thêm dòng thuốc</span>
          </button>
        </div>

        {/* Nội dung danh sách dòng nhập */}
        <div className="flex-1 space-y-3 overflow-y-auto bg-bg-subtle/60 px-4 py-4 sm:px-5">
          {scanBanner ? (
            <div
              role="status"
              className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-5 ${
                scanBanner.tone === "error"
                  ? "border-critical-fg/25 bg-critical-bg text-critical-fg"
                  : scanBanner.tone === "warning"
                    ? "border-warning-fg/30 bg-warning-bg text-warning-fg"
                    : "border-border-accent bg-surface-highlight text-primary-accessible"
              }`}
            >
              <span>{scanBanner.text}</span>
              <button
                type="button"
                onClick={() => setScanBanner(null)}
                aria-label="Đóng thông báo quét"
                className="rounded p-0.5 hover:bg-black/5"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          ) : null}

          {submitBanner ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-critical-fg/25 bg-critical-bg px-3.5 py-2.5 text-xs font-medium text-critical-fg"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{submitBanner}</span>
            </div>
          ) : null}

          {evaluatedRows.map(({ row, drug, converted, guardrails }, index) => {
            const isSaved = row.status === "SAVED";
            const isLocked = isSaved || isSubmitting;

            return (
              <div
                key={row.rowId}
                className={`rounded-xl border bg-white p-4 shadow-xs transition-colors ${
                  isSaved
                    ? "border-safe-fg/40 bg-safe-bg/25"
                    : !guardrails.canSubmit
                      ? "border-critical-fg/35"
                      : guardrails.warnings.length > 0
                        ? "border-warning-fg/40"
                        : "border-border"
                }`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-bg-subtle px-2 py-0.5 font-mono text-xs font-bold text-ink">
                      Dòng #{index + 1}
                    </span>
                    {isSaved ? (
                      <span className="badge badge-safe">
                        <CheckCircle2 className="h-3 w-3" aria-hidden />
                        <span>Đã nhập kho</span>
                      </span>
                    ) : row.status === "SAVING" ? (
                      <span className="badge border-border-accent bg-surface-highlight text-primary-accessible">
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                        <span>Đang lưu...</span>
                      </span>
                    ) : !guardrails.canSubmit ? (
                      <span className="badge badge-critical">
                        <AlertCircle className="h-3 w-3" aria-hidden />
                        <span>Cần sửa trước khi lưu</span>
                      </span>
                    ) : guardrails.warnings.length > 0 ? (
                      <span className="badge badge-warning">
                        <AlertTriangle className="h-3 w-3" aria-hidden />
                        <span>Có cảnh báo</span>
                      </span>
                    ) : (
                      <span className="badge badge-safe">
                        <CheckCircle2 className="h-3 w-3" aria-hidden />
                        <span>Hợp lệ</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Chuyển đổi Nhập lẻ / Nhập theo Hộp-Vỉ */}
                    <div
                      role="group"
                      aria-label={`Chế độ đơn vị dòng ${index + 1}`}
                      className="inline-flex overflow-hidden rounded-lg border border-border bg-bg-subtle p-0.5 text-[11px] font-semibold"
                    >
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => updateRow(row.rowId, { mode: "UNIT" })}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          row.mode === "UNIT"
                            ? "bg-white text-primary-accessible shadow-xs"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        Nhập lẻ ({drug?.unit ?? "đv"})
                      </button>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => updateRow(row.rowId, { mode: "PACK" })}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          row.mode === "PACK"
                            ? "bg-white text-primary-accessible shadow-xs"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        Nhập theo Hộp/Vỉ
                      </button>
                    </div>

                    {rows.length > 1 && !isSaved ? (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => handleRemoveRow(row.rowId)}
                        aria-label={`Xóa dòng ${index + 1}`}
                        className="rounded-lg border border-border p-1.5 text-ink-muted hover:border-critical-fg/30 hover:bg-critical-bg hover:text-critical-fg disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Hàng 1: Chọn thuốc + Mã lô + Hạn dùng */}
                <div className="grid gap-3 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <label className="mb-1 block text-xs font-semibold text-ink-muted">
                      Thuốc trong danh mục <span className="text-critical-fg">*</span>
                    </label>
                    <DrugSearchCombobox
                      drugs={drugs}
                      ingredientsByDrugId={ingredientsByDrugId}
                      value={row.drugId}
                      onChange={(newDrugId) => handleChangeDrug(row.rowId, newDrugId)}
                      disabled={isLocked}
                      unmatchedHint={row.unmatchedHint}
                    />
                  </div>

                  <div className="lg:col-span-4">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-ink-muted">
                        Mã lô sản xuất <span className="text-critical-fg">*</span>
                      </label>
                      {!isLocked && drug ? (
                        <button
                          type="button"
                          onClick={() => handleSuggestBatch(row.rowId)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-accessible hover:underline"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden />
                          <span>Gợi ý mã</span>
                        </button>
                      ) : null}
                    </div>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={row.batchNumber}
                      onChange={(e) =>
                        updateRow(row.rowId, {
                          batchNumber: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="VD: LOT-AMLOR-2612"
                      className="min-h-[42px] w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none disabled:opacity-60"
                    />
                  </div>

                  <div className="lg:col-span-3">
                    <label className="mb-1 block text-xs font-semibold text-ink-muted">
                      Hạn sử dụng <span className="text-critical-fg">*</span>
                    </label>
                    <input
                      type="date"
                      disabled={isLocked}
                      value={row.expiryDate}
                      onChange={(e) =>
                        updateRow(row.rowId, { expiryDate: e.target.value })
                      }
                      className="min-h-[42px] w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60"
                    />
                  </div>
                </div>

                {/* Hàng 2: Số lượng & Giá nhập (tùy chế độ) */}
                {row.mode === "UNIT" ? (
                  <div className="mt-3 grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs font-semibold text-ink-muted">
                        Số lượng nhập ({drug?.unit ?? "đơn vị lẻ"}){" "}
                        <span className="text-critical-fg">*</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        disabled={isLocked}
                        value={row.unitQuantity}
                        onChange={(e) =>
                          updateRow(row.rowId, { unitQuantity: e.target.value })
                        }
                        className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1 flex items-center justify-between text-xs font-semibold text-ink-muted">
                        <span>
                          Giá nhập / {drug?.unit ?? "đơn vị"} (VND){" "}
                          <span className="text-critical-fg">*</span>
                        </span>
                        {row.costFromHistory ? (
                          <span className="text-[10px] font-medium text-primary-accessible">
                            Gần nhất
                          </span>
                        ) : null}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        disabled={isLocked}
                        value={row.unitCostPrice}
                        onChange={(e) =>
                          updateRow(row.rowId, {
                            unitCostPrice: e.target.value,
                            costEditedManually: true,
                            costFromHistory: false,
                          })
                        }
                        className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <div className="flex items-end sm:col-span-4">
                      <div className="w-full rounded-lg border border-border bg-bg-subtle px-3 py-2 text-xs">
                        <span className="text-ink-muted">Thành tiền dòng:</span>
                        <span className="ml-1.5 font-mono font-bold text-ink">
                          {formatVnd(converted.lineTotalCost)}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2 rounded-lg border border-border-accent bg-surface-highlight/60 p-3">
                    <div className="grid gap-3 sm:grid-cols-12">
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-xs font-semibold text-ink-muted">
                          Số hộp/vỉ <span className="text-critical-fg">*</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          step={1}
                          disabled={isLocked}
                          value={row.packCount}
                          onChange={(e) =>
                            updateRow(row.rowId, { packCount: e.target.value })
                          }
                          className="w-full rounded-lg border border-border bg-white px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-xs font-semibold text-ink-muted">
                          Quy cách ({drug?.unit ?? "đv"} / hộp){" "}
                          <span className="text-critical-fg">*</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          step={1}
                          disabled={isLocked}
                          value={row.unitsPerPack}
                          onChange={(e) =>
                            updateRow(row.rowId, { unitsPerPack: e.target.value })
                          }
                          className="w-full rounded-lg border border-border bg-white px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60"
                        />
                        <div className="mt-1 flex flex-wrap gap-1">
                          {PACK_SIZE_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={isLocked}
                              onClick={() =>
                                updateRow(row.rowId, {
                                  unitsPerPack: String(preset),
                                })
                              }
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                row.unitsPerPack === String(preset)
                                  ? "border-primary-accessible bg-primary-accessible text-white"
                                  : "border-border bg-white text-ink-muted hover:text-ink"
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="sm:col-span-5">
                        <label className="mb-1 block text-xs font-semibold text-ink-muted">
                          Giá nhập mỗi hộp/vỉ (VND){" "}
                          <span className="text-critical-fg">*</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          disabled={isLocked}
                          value={row.costPerPack}
                          onChange={(e) =>
                            updateRow(row.rowId, {
                              costPerPack: e.target.value,
                              costEditedManually: true,
                              costFromHistory: false,
                            })
                          }
                          className="w-full rounded-lg border border-border bg-white px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-accent/60 pt-2 text-xs">
                      <span className="text-ink-muted">
                        Tự động quy đổi:{" "}
                        <strong className="font-mono text-primary-accessible">
                          {formatNumberVi(converted.totalUnits)}{" "}
                          {drug?.unit ?? "đơn vị"}
                        </strong>{" "}
                        nhập kho · Đơn giá lẻ:{" "}
                        <strong className="font-mono text-ink">
                          {formatVnd(converted.unitCost)}
                        </strong>
                        /{drug?.unit ?? "đv"}
                      </span>
                      <span className="font-mono font-bold text-ink">
                        Thành tiền: {formatVnd(converted.lineTotalCost)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Lỗi chặn / Cảnh báo vàng / Lỗi API */}
                {row.saveError ? (
                  <p className="mt-2 rounded-lg border border-critical-fg/25 bg-critical-bg px-3 py-2 text-xs font-semibold text-critical-fg">
                    Lỗi lưu: {row.saveError}
                  </p>
                ) : null}

                {!isSaved && guardrails.errors.length > 0 ? (
                  <div className="mt-2 space-y-1 rounded-lg border border-critical-fg/25 bg-critical-bg px-3 py-2 text-xs font-semibold text-critical-fg">
                    {guardrails.errors.map((err) => (
                      <p key={err}>• {err}</p>
                    ))}
                  </div>
                ) : null}

                {!isSaved && guardrails.warnings.length > 0 ? (
                  <div className="mt-2 space-y-1 rounded-lg border border-warning-fg/30 bg-warning-bg px-3 py-2 text-xs font-medium text-warning-fg">
                    {guardrails.warnings.map((warn) => (
                      <p key={warn}>• {warn}</p>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Footer tổng kết & nút Xác nhận nhập tất cả */}
        <div className="flex flex-col justify-between gap-3 border-t border-border bg-white px-5 py-4 sm:flex-row sm:items-center">
          <div className="text-xs text-ink-muted">
            <p>
              Tổng chưa lưu:{" "}
              <strong className="font-mono text-ink">
                {summary.unsavedCount}
              </strong>{" "}
              lô ·{" "}
              <strong className="font-mono text-primary-accessible">
                {formatNumberVi(summary.totalUnits)}
              </strong>{" "}
              đơn vị lẻ · Tổng giá trị:{" "}
              <strong className="font-mono text-ink">
                {formatVnd(summary.totalCost)}
              </strong>
            </p>
            {summary.blockingRowCount > 0 ? (
              <p className="mt-0.5 font-semibold text-critical-fg">
                Có {summary.blockingRowCount} dòng lỗi chặn (vd: lô hết hạn,
                thiếu thuốc hoặc trùng mã lô) cần sửa trước khi lưu.
              </p>
            ) : progressText ? (
              <p className="mt-0.5 font-semibold text-primary-accessible">
                {progressText}
              </p>
            ) : summary.savedCount > 0 ? (
              <p className="mt-0.5 font-semibold text-safe-fg">
                Đã lưu thành công {summary.savedCount} dòng trong phiếu này.
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="rounded-lg border border-border bg-bg px-4 py-2 text-sm font-semibold text-ink hover:bg-bg-subtle disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!summary.canSubmitAll}
              onClick={() => void handleSubmitAll()}
              className="btn-primary min-h-[42px] px-5 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  <span>{progressText ?? "Đang nhập..."}</span>
                </>
              ) : (
                <span>Xác nhận nhập tất cả ({summary.unsavedCount})</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
