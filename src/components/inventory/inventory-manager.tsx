"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  Lock,
  PackagePlus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import { BulkStockInModal } from "@/components/inventory/bulk-stock-in-modal";
import { DrugSearchCombobox } from "@/components/inventory/drug-search-combobox";
import {
  InventoryVoucherPreviewModal,
  InventoryVoucherPrintSheet,
  type InventoryClinicPrintInfo,
  type InventoryPrintVoucher,
} from "@/components/inventory/inventory-print-voucher";
import { formatDateVi, formatNumberVi, formatVnd } from "@/lib/format-vi";
import {
  downloadInventoryCsv,
  downloadInventoryXlsx,
  type InventoryReportRow,
} from "@/lib/inventory-excel";
import {
  computeConvertedStockIn,
  diffDaysFromToday,
  evaluateStockInGuardrails,
  getLatestOrEstimatedUnitCost,
  LOW_STOCK_THRESHOLD,
  normalizeSearchText,
  PACK_SIZE_PRESETS,
  suggestBatchNumber,
  type UnitInputMode,
} from "@/lib/inventory-helpers";
import type { Drug, InventoryBatch } from "@/lib/types";

type QuickFilter = "ALL" | "EXPIRED" | "NEAR_EXPIRY" | "LOW_STOCK";

function makeVoucherCode(prefix: "PNK" | "PXK" | "BBKK", todayStr: string): string {
  const compactDate = todayStr.replace(/-/g, "");
  if (prefix === "BBKK") {
    return `${prefix}-${compactDate}`;
  }
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const hh = String(vnNow.getUTCHours()).padStart(2, "0");
  const mm = String(vnNow.getUTCMinutes()).padStart(2, "0");
  return `${prefix}-${compactDate}-${hh}${mm}`;
}

interface InventoryManagerProps {
  initialDrugs: Drug[];
  initialBatches: InventoryBatch[];
  ingredientsByDrugId: Record<string, string>;
  clinicInfo: InventoryClinicPrintInfo;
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
  ingredientsText: string;
  batches: BatchWithStatus[];
  validStockQty: number;
  nearExpiryBatchCount: number;
  expiredBatchCount: number;
  totalBatchCount: number;
  isLowStock: boolean;
}

export function InventoryManager({
  initialDrugs,
  initialBatches,
  ingredientsByDrugId,
  clinicInfo,
  todayStr,
  isClinicVerified,
  dbError,
}: InventoryManagerProps) {
  const router = useRouter();
  const deductInFlightRef = useRef(false);
  const singleSubmitInFlightRef = useRef(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [lastActionVoucher, setLastActionVoucher] =
    useState<InventoryPrintVoucher | null>(null);
  const [activeVoucher, setActiveVoucher] =
    useState<InventoryPrintVoucher | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setExportMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [exportMenuOpen]);

  const [deductingBatchId, setDeductingBatchId] = useState<string | null>(null);
  const [deductPopoverBatchId, setDeductPopoverBatchId] = useState<
    string | null
  >(null);
  const [customDeductQty, setCustomDeductQty] = useState("5");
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

  // Phiếu nhập kho nhiều thuốc (Modal)
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkModalKey, setBulkModalKey] = useState(0);

  // Modal Nhập lô thuốc lẻ (đã nâng cấp quy đổi đơn vị & rào chắn an toàn)
  const [modalOpen, setModalOpen] = useState(false);
  const [drugId, setDrugId] = useState<string>(initialDrugs[0]?.id ?? "");
  const [batchNumber, setBatchNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [unitMode, setUnitMode] = useState<UnitInputMode>("UNIT");
  const [quantity, setQuantity] = useState("100");
  const [costPrice, setCostPrice] = useState(() => {
    const first = initialDrugs[0];
    return first
      ? String(getLatestOrEstimatedUnitCost(first, initialBatches).unitCost)
      : "1000";
  });
  const [packCount, setPackCount] = useState("5");
  const [unitsPerPack, setUnitsPerPack] = useState("30");
  const [costPerPack, setCostPerPack] = useState("30000");
  const [costEditedManually, setCostEditedManually] = useState(false);
  const [costFromHistory, setCostFromHistory] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const drugById = useMemo(
    () => new Map(initialDrugs.map((d) => [d.id, d])),
    [initialDrugs],
  );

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
        ingredientsText: ingredientsByDrugId[drug.id] ?? "",
        batches: enriched,
        validStockQty,
        nearExpiryBatchCount,
        expiredBatchCount,
        totalBatchCount: enriched.length,
        isLowStock: validStockQty <= LOW_STOCK_THRESHOLD,
      };
    });

    // Ưu tiên thuốc có lô kho hiển thị trước, sau đó sắp xếp theo tên thương mại
    return groups.sort((a, b) => {
      const aHas = a.totalBatchCount > 0 ? 0 : 1;
      const bHas = b.totalBatchCount > 0 ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return a.drug.brand_name.localeCompare(b.drug.brand_name, "vi");
    });
  }, [batches, ingredientsByDrugId, initialDrugs, todayStr]);

  const summaryStats = useMemo(() => {
    let totalValidUnits = 0;
    let totalNearExpiryBatches = 0;
    let totalExpiredBatches = 0;
    let totalValidValue = 0;
    let drugsWithExpired = 0;
    let drugsWithNearExpiry = 0;
    let lowStockDrugs = 0;

    for (const group of groupedDrugs) {
      totalValidUnits += group.validStockQty;
      totalNearExpiryBatches += group.nearExpiryBatchCount;
      totalExpiredBatches += group.expiredBatchCount;
      if (group.expiredBatchCount > 0) drugsWithExpired += 1;
      if (group.nearExpiryBatchCount > 0) drugsWithNearExpiry += 1;
      if (group.isLowStock) lowStockDrugs += 1;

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
      drugsWithExpired,
      drugsWithNearExpiry,
      lowStockDrugs,
    };
  }, [groupedDrugs]);

  const normalizedQuery = normalizeSearchText(searchQuery);

  const filteredGroups = useMemo(() => {
    return groupedDrugs.filter((group) => {
      if (quickFilter === "EXPIRED" && group.expiredBatchCount === 0) {
        return false;
      }
      if (quickFilter === "NEAR_EXPIRY" && group.nearExpiryBatchCount === 0) {
        return false;
      }
      if (quickFilter === "LOW_STOCK" && !group.isLowStock) {
        return false;
      }

      if (!normalizedQuery) return true;

      const drugNameMatch = normalizeSearchText(group.drug.brand_name).includes(
        normalizedQuery,
      );
      const drugCodeMatch = normalizeSearchText(group.drug.code).includes(
        normalizedQuery,
      );
      const ingredientMatch = normalizeSearchText(
        group.ingredientsText,
      ).includes(normalizedQuery);
      const batchMatch = group.batches.some((b) =>
        normalizeSearchText(b.batch_number).includes(normalizedQuery),
      );

      return drugNameMatch || drugCodeMatch || ingredientMatch || batchMatch;
    });
  }, [groupedDrugs, quickFilter, normalizedQuery]);

  const selectedModalDrug = drugId ? (drugById.get(drugId) ?? null) : null;

  const modalConverted = useMemo(
    () =>
      computeConvertedStockIn({
        mode: unitMode,
        unitQuantity: quantity,
        unitCostPrice: costPrice,
        packCount,
        unitsPerPack,
        costPerPack,
      }),
    [costPerPack, costPrice, packCount, quantity, unitMode, unitsPerPack],
  );

  const modalDuplicateBatchNumbers = useMemo(() => {
    if (!drugId) return [];
    return batches
      .filter((b) => b.drug_id === drugId)
      .map((b) => b.batch_number);
  }, [batches, drugId]);

  const modalGuardrails = useMemo(
    () =>
      evaluateStockInGuardrails({
        drug: selectedModalDrug,
        batchNumber,
        expiryDate,
        converted: modalConverted,
        todayStr,
        duplicateBatchNumbers: modalDuplicateBatchNumbers,
      }),
    [
      batchNumber,
      expiryDate,
      modalConverted,
      modalDuplicateBatchNumbers,
      selectedModalDrug,
      todayStr,
    ],
  );

  function toggleExpand(id: string) {
    setExpandedDrugIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function openBulkModal() {
    setBulkModalKey((k) => k + 1);
    setBulkModalOpen(true);
  }

  function openCreateModal(preselectedDrugId?: string) {
    const targetDrugId = preselectedDrugId ?? initialDrugs[0]?.id ?? "";
    const targetDrug = initialDrugs.find((d) => d.id === targetDrugId) ?? null;
    const reserved = targetDrug
      ? batches
          .filter((b) => b.drug_id === targetDrug.id)
          .map((b) => b.batch_number)
      : [];
    const costInfo = targetDrug
      ? getLatestOrEstimatedUnitCost(targetDrug, batches)
      : { unitCost: 1000, isFromHistory: false };

    setDrugId(targetDrugId);
    setBatchNumber(
      targetDrug ? suggestBatchNumber(targetDrug.code, todayStr, reserved) : "",
    );
    setExpiryDate("");
    setUnitMode("UNIT");
    setQuantity("100");
    setCostPrice(String(costInfo.unitCost));
    setPackCount("5");
    setUnitsPerPack("30");
    setCostPerPack(String(costInfo.unitCost * 30));
    setCostEditedManually(false);
    setCostFromHistory(costInfo.isFromHistory);
    setSubmitError(null);
    setModalOpen(true);
  }

  function handleSelectModalDrug(newDrugId: string) {
    const targetDrug = drugById.get(newDrugId) ?? null;
    setDrugId(newDrugId);
    if (targetDrug) {
      const reserved = batches
        .filter((b) => b.drug_id === targetDrug.id)
        .map((b) => b.batch_number);
      setBatchNumber(suggestBatchNumber(targetDrug.code, todayStr, reserved));
      if (!costEditedManually) {
        const costInfo = getLatestOrEstimatedUnitCost(targetDrug, batches);
        const perPackNum = Math.max(1, Number(unitsPerPack) || 30);
        setCostPrice(String(costInfo.unitCost));
        setCostPerPack(String(costInfo.unitCost * perPackNum));
        setCostFromHistory(costInfo.isFromHistory);
      }
    }
  }

  function handleSuggestSingleBatch() {
    if (!selectedModalDrug) return;
    setBatchNumber(
      suggestBatchNumber(
        selectedModalDrug.code,
        todayStr,
        modalDuplicateBatchNumbers,
      ),
    );
  }

  async function handleCreateBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (singleSubmitInFlightRef.current || !modalGuardrails.canSubmit) {
      setSubmitError(
        modalGuardrails.errors[0] ??
          "Vui lòng kiểm tra lại các thông tin nhập lô bên dưới.",
      );
      return;
    }

    setSubmitError(null);
    singleSubmitInFlightRef.current = true;
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          drug_id: drugId,
          batch_number: batchNumber.trim().toUpperCase(),
          expiry_date: expiryDate.trim(),
          quantity: modalConverted.totalUnits,
          cost_price: modalConverted.unitCost,
        }),
      });

      const payload = (await response.json()) as {
        data?: InventoryBatch;
        error?: string;
      };

      if (!response.ok || !payload.data) {
        setSubmitError(payload.error ?? "Không thể nhập lô thuốc mới.");
        return;
      }

      const createdBatch = payload.data;
      const createdDrug = drugById.get(createdBatch.drug_id);
      const lineQty = Number(createdBatch.quantity_initial);
      const lineUnitCost = Number(createdBatch.cost_price);

      setBatches((prev) => [...prev, createdBatch]);
      setExpandedDrugIds((prev) => ({
        ...prev,
        [createdBatch.drug_id]: true,
      }));
      setModalOpen(false);
      setLastActionVoucher({
        kind: "STOCK_IN",
        voucherCode: makeVoucherCode("PNK", todayStr),
        createdAtIso: createdBatch.created_at || new Date().toISOString(),
        lines: [
          {
            brandName: createdDrug?.brand_name ?? "Thuốc trong danh mục",
            drugCode: createdDrug?.code ?? "—",
            batchNumber: createdBatch.batch_number,
            expiryDate: createdBatch.expiry_date,
            unit: createdDrug?.unit ?? "đv",
            quantity: lineQty,
            unitCost: lineUnitCost,
            lineTotal: lineQty * lineUnitCost,
          },
        ],
      });
      setSuccessBanner(
        `Đã nhập thành công lô ${createdBatch.batch_number} (${formatNumberVi(lineQty)} đơn vị) và lưu vào lịch sử đối soát.`,
      );
      router.refresh();
    } catch {
      setSubmitError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
      singleSubmitInFlightRef.current = false;
    }
  }

  function handleBulkBatchesCreated(createdBatches: InventoryBatch[]) {
    if (createdBatches.length === 0) return;
    setBatches((prev) => {
      const existingIds = new Set(prev.map((b) => b.id));
      const next = [...prev];
      for (const batch of createdBatches) {
        if (!existingIds.has(batch.id)) {
          next.push(batch);
          existingIds.add(batch.id);
        }
      }
      return next;
    });
    setExpandedDrugIds((prev) => {
      const next = { ...prev };
      for (const batch of createdBatches) {
        next[batch.drug_id] = true;
      }
      return next;
    });
    const totalUnits = createdBatches.reduce(
      (sum, b) => sum + Number(b.quantity_initial),
      0,
    );
    setLastActionVoucher({
      kind: "STOCK_IN",
      voucherCode: makeVoucherCode("PNK", todayStr),
      createdAtIso: new Date().toISOString(),
      lines: createdBatches.map((batch) => {
        const drug = drugById.get(batch.drug_id);
        const qty = Number(batch.quantity_initial);
        const unitCost = Number(batch.cost_price);
        return {
          brandName: drug?.brand_name ?? "Thuốc trong danh mục",
          drugCode: drug?.code ?? "—",
          batchNumber: batch.batch_number,
          expiryDate: batch.expiry_date,
          unit: drug?.unit ?? "đv",
          quantity: qty,
          unitCost,
          lineTotal: qty * unitCost,
        };
      }),
      note: "Nhập theo phiếu nhiều thuốc",
    });
    setSuccessBanner(
      `Đã nhập thành công phiếu gồm ${createdBatches.length} lô thuốc (${formatNumberVi(totalUnits)} đơn vị lẻ) vào kho.`,
    );
    router.refresh();
  }

  const handleDeductBatch = async (batch: BatchWithStatus, qty: number) => {
    if (
      deductInFlightRef.current ||
      !isClinicVerified ||
      batch.status === "EXPIRED" ||
      batch.quantity_remaining < 1
    ) {
      return;
    }

    const cleanQty = Math.trunc(qty);
    if (!Number.isFinite(cleanQty) || cleanQty < 1) {
      setDeductError("Số lượng xuất lẻ phải là số nguyên lớn hơn 0.");
      return;
    }
    if (cleanQty > batch.quantity_remaining) {
      setDeductError(
        `Lô ${batch.batch_number} chỉ còn ${batch.quantity_remaining} đơn vị, không thể xuất ${cleanQty}.`,
      );
      return;
    }

    deductInFlightRef.current = true;
    setDeductingBatchId(batch.id);
    setDeductError(null);
    setSuccessBanner(null);
    setLastActionVoucher(null);

    try {
      const res = await fetch("/api/inventory/deduct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch_id: batch.id, qty: cleanQty }),
      });
      const payload = (await res.json()) as {
        data?: InventoryBatch;
        error?: string;
      };
      if (!res.ok || !payload.data) {
        setDeductError(payload.error ?? "Không thể xuất kho lô thuốc.");
      } else {
        const drug = drugById.get(batch.drug_id);
        const unitCost = Number(payload.data.cost_price);
        setBatches((prev) =>
          prev.map((b) => (b.id === batch.id ? payload.data! : b)),
        );
        setDeductPopoverBatchId(null);
        setLastActionVoucher({
          kind: "STOCK_OUT",
          voucherCode: makeVoucherCode("PXK", todayStr),
          createdAtIso: new Date().toISOString(),
          item: {
            brandName: drug?.brand_name ?? "Thuốc trong kho",
            drugCode: drug?.code ?? "—",
            batchNumber: batch.batch_number,
            fefoLabel: batch.fefoRank ? `Thứ tự FEFO #${batch.fefoRank}` : "Lô còn hạn",
            expiryDate: batch.expiry_date,
            unit: drug?.unit ?? "đv",
            quantityDeducted: cleanQty,
            quantityRemaining: payload.data.quantity_remaining,
            unitCost,
            lineTotal: cleanQty * unitCost,
          },
        });
        setSuccessBanner(
          `Đã xuất ${formatNumberVi(cleanQty)} đơn vị từ lô ${batch.batch_number}. Số lượng còn lại: ${formatNumberVi(payload.data.quantity_remaining)}.`,
        );
        router.refresh();
      }
    } catch {
      setDeductError("Lỗi kết nối khi xuất kho.");
    } finally {
      setDeductingBatchId(null);
      deductInFlightRef.current = false;
    }
  };

  function buildReportRows(): {
    allRows: InventoryReportRow[];
    alertRows: InventoryReportRow[];
  } {
    const allRows: InventoryReportRow[] = [];
    const alertRows: InventoryReportRow[] = [];

    for (const group of groupedDrugs) {
      for (const batch of group.batches) {
        const fefoStatus =
          batch.status === "EXPIRED"
            ? "ĐÃ KHÓA — Hết hạn"
            : batch.status === "EMPTY"
              ? "Đã xuất hết"
              : batch.status === "NEAR_EXPIRY"
                ? `Ưu tiên xuất #${batch.fefoRank ?? 1} (Cận hạn)`
                : batch.fefoRank === 1
                  ? "Ưu tiên xuất #1"
                  : `Thứ tự FEFO #${batch.fefoRank ?? 1}`;

        const costPriceVal = Number(batch.cost_price);
        const qtyRem = Number(batch.quantity_remaining);

        const row: InventoryReportRow = {
          stt: allRows.length + 1,
          drugCode: group.drug.code,
          brandName: group.drug.brand_name,
          activeIngredients: group.ingredientsText,
          batchNumber: batch.batch_number,
          expiryDateVi: formatDateVi(batch.expiry_date),
          daysLeft: batch.daysLeft,
          quantityRemaining: qtyRem,
          quantityInitial: Number(batch.quantity_initial),
          unit: group.drug.unit,
          costPrice: costPriceVal,
          stockValue: qtyRem * costPriceVal,
          sellingPrice: Number(group.drug.unit_price),
          fefoStatus,
          rowTone: batch.status,
        };

        allRows.push(row);
        if (batch.status === "EXPIRED" || batch.status === "NEAR_EXPIRY") {
          alertRows.push({ ...row, stt: alertRows.length + 1 });
        }
      }
    }

    return { allRows, alertRows };
  }

  function handleExportExcel(mode: "FULL" | "ALERTS_ONLY" | "CSV") {
    setExportMenuOpen(false);
    const { allRows, alertRows } = buildReportRows();
    if (mode === "CSV") {
      const filename = downloadInventoryCsv({ todayStr, rows: allRows });
      setLastActionVoucher(null);
      setSuccessBanner(
        `Đã xuất file bảng tính ${filename} (${allRows.length} lô thuốc, chuẩn UTF-8 mở đẹp trên Excel Windows).`,
      );
      return;
    }

    const filename = downloadInventoryXlsx({
      clinicName: clinicInfo.name,
      todayStr,
      allRows,
      alertRows,
      mode,
    });
    setLastActionVoucher(null);
    setSuccessBanner(
      mode === "FULL"
        ? `Đã xuất báo cáo Excel 2 sheet: ${filename} (${allRows.length} lô, gồm ${alertRows.length} lô cận hạn/hết hạn).`
        : `Đã xuất danh sách cảnh báo: ${filename} (${alertRows.length} lô cận hạn & hết hạn).`,
    );
  }

  function handleOpenExpiredAuditVoucher() {
    const expiredLines = groupedDrugs.flatMap((group) =>
      group.batches
        .filter((b) => b.status === "EXPIRED" && b.quantity_remaining > 0)
        .map((b) => {
          const qty = Number(b.quantity_remaining);
          const cost = Number(b.cost_price);
          return {
            brandName: group.drug.brand_name,
            drugCode: group.drug.code,
            batchNumber: b.batch_number,
            expiryDate: b.expiry_date,
            daysOverdue: Math.abs(b.daysLeft),
            unit: group.drug.unit,
            quantityRemaining: qty,
            unitCost: cost,
            estimatedLoss: qty * cost,
          };
        }),
    );

    if (expiredLines.length === 0) return;

    setActiveVoucher({
      kind: "EXPIRED_AUDIT",
      voucherCode: makeVoucherCode("BBKK", todayStr),
      createdAtIso: new Date().toISOString(),
      lines: expiredLines,
    });
  }

  return (
    <>
      <div className={activeVoucher ? "space-y-6 print:hidden" : "space-y-6"}>
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Kho thuốc
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Quản lý từng lô thuốc theo hạn sử dụng. Hệ thống tự động ưu tiên lô
            sắp hết hạn xuất trước và khóa lô đã quá hạn.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {/* Nút Biên bản lô hết hạn (chỉ nhấn mạnh khi kho có lô quá hạn) */}
          {summaryStats.totalExpiredBatches > 0 ? (
            <button
              type="button"
              onClick={handleOpenExpiredAuditVoucher}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-critical-fg/35 bg-critical-bg px-3 py-2 text-xs font-bold text-critical-fg transition-colors hover:bg-red-100 sm:text-sm"
            >
              <Printer className="h-4 w-4 shrink-0" aria-hidden />
              <span>
                Biên bản lô hết hạn ({summaryStats.totalExpiredBatches})
              </span>
            </button>
          ) : null}

          {/* Menu Xuất báo cáo Excel */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              disabled={batches.length === 0 || Boolean(dbError)}
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              onClick={() => setExportMenuOpen((prev) => !prev)}
              className="btn-outline px-3 py-2 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-60"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-safe-fg" aria-hidden />
              <span>Xuất báo cáo Excel</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
            </button>

            {exportMenuOpen ? (
              <div
                role="menu"
                aria-label="Tùy chọn xuất báo cáo kho"
                className="absolute right-0 z-40 mt-1.5 w-72 overflow-hidden rounded-xl border border-border-strong bg-white p-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleExportExcel("FULL")}
                  className="flex w-full flex-col items-start rounded-lg px-3 py-2 text-left transition-colors hover:bg-surface-highlight"
                >
                  <span className="text-xs font-bold text-ink">
                    Báo cáo đầy đủ (.xlsx — 2 Sheet)
                  </span>
                  <span className="mt-0.5 text-[11px] text-ink-muted">
                    Gồm Tồn kho theo lô &amp; Lô cận hạn/Hết hạn
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleExportExcel("ALERTS_ONLY")}
                  className="flex w-full flex-col items-start rounded-lg px-3 py-2 text-left transition-colors hover:bg-warning-bg"
                >
                  <span className="text-xs font-bold text-warning-fg">
                    Chỉ Lô cận hạn &amp; Hết hạn (.xlsx)
                  </span>
                  <span className="mt-0.5 text-[11px] text-ink-muted">
                    Tô màu đỏ/vàng sẵn để kiểm kê nhanh
                  </span>
                </button>
                <div className="my-1 border-t border-border" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleExportExcel("CSV")}
                  className="flex w-full flex-col items-start rounded-lg px-3 py-2 text-left transition-colors hover:bg-bg-subtle"
                >
                  <span className="text-xs font-semibold text-ink">
                    Xuất bảng tính .CSV (UTF-8 BOM)
                  </span>
                  <span className="mt-0.5 text-[11px] text-ink-muted">
                    Tương thích mọi phần mềm kế toán &amp; Excel
                  </span>
                </button>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => openCreateModal()}
            disabled={initialDrugs.length === 0 || Boolean(dbError)}
            className="btn-outline px-3 py-2 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden />
            <span>Nhập lô lẻ</span>
          </button>

          <button
            type="button"
            onClick={openBulkModal}
            disabled={initialDrugs.length === 0 || Boolean(dbError)}
            className="btn-primary px-4 py-2 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            <PackagePlus className="h-4 w-4 shrink-0" aria-hidden />
            <span>Nhập kho nhiều thuốc</span>
          </button>
        </div>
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
          className="flex items-center justify-between gap-3 rounded-lg border border-[#fecaca] bg-critical-bg px-4 py-3 text-xs font-semibold text-critical-fg"
        >
          <span>{deductError}</span>
          <button
            type="button"
            onClick={() => setDeductError(null)}
            aria-label="Đóng lỗi xuất kho"
            className="rounded p-0.5 hover:bg-critical-fg/10"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-safe-fg/25 bg-safe-bg px-4 py-3 text-sm text-safe-fg">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            <span className="font-medium">{successBanner}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {lastActionVoucher ? (
              <button
                type="button"
                onClick={() => setActiveVoucher(lastActionVoucher)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-safe-fg/40 bg-white px-3 py-1.5 text-xs font-bold text-safe-fg transition-colors hover:bg-safe-fg/10"
              >
                <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  {lastActionVoucher.kind === "STOCK_IN"
                    ? "In Phiếu nhập kho"
                    : lastActionVoucher.kind === "STOCK_OUT"
                      ? "In Phiếu xuất"
                      : "In Biên bản"}
                </span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setSuccessBanner(null);
                setLastActionVoucher(null);
              }}
              className="rounded p-1 hover:bg-safe-fg/10"
              aria-label="Đóng thông báo"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      ) : null}

      {/* Thống kê tổng quan kho dạng lưới phẳng 1px */}
      <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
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
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-ink-muted">
              Lô hết hạn đã khóa
            </p>
            {summaryStats.totalExpiredBatches > 0 ? (
              <button
                type="button"
                onClick={handleOpenExpiredAuditVoucher}
                className="inline-flex items-center gap-1 rounded border border-critical-fg/30 bg-critical-bg px-2 py-0.5 text-[10px] font-bold text-critical-fg hover:bg-red-100"
              >
                <Printer className="h-3 w-3" aria-hidden />
                <span>In biên bản GPP</span>
              </button>
            ) : null}
          </div>
          <p className="stat-num mt-2 text-3xl font-bold text-critical-fg">
            {formatNumberVi(summaryStats.totalExpiredBatches)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Đã chặn xuất nhầm cho người bệnh
          </p>
        </div>
      </div>

      {/* Thanh tìm kiếm & 4 chip lọc nhanh */}
      <div className="card flex flex-col gap-3 bg-bg p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tên thuốc, hoạt chất, mã thuốc hoặc số lô..."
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
            Tất cả ({summaryStats.totalDrugs})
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
            Có lô hết hạn ({summaryStats.drugsWithExpired})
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
            Có lô cận hạn ({summaryStats.drugsWithNearExpiry})
          </button>
          <button
            type="button"
            onClick={() => setQuickFilter("LOW_STOCK")}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              quickFilter === "LOW_STOCK"
                ? "border-border-accent bg-surface-highlight text-primary-accessible"
                : "border-border bg-bg text-ink-muted hover:bg-bg-subtle hover:text-ink"
            }`}
          >
            Tồn thấp ({summaryStats.lowStockDrugs})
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
                        {group.ingredientsText ? (
                          <>
                            <span className="font-medium text-ink">
                              {group.ingredientsText}
                            </span>{" "}
                            ·{" "}
                          </>
                        ) : null}
                        Đơn vị: {group.drug.unit} · Đơn giá bán:{" "}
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

                    {group.isLowStock ? (
                      <span className="badge border-border-accent bg-surface-highlight text-primary-accessible">
                        Tồn thấp
                      </span>
                    ) : null}

                    {group.nearExpiryBatchCount === 0 &&
                    group.expiredBatchCount === 0 &&
                    !group.isLowStock &&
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
                              const isDeductDisabled =
                                !isClinicVerified ||
                                batch.status === "EXPIRED" ||
                                batch.status === "EMPTY" ||
                                deductingBatchId === batch.id;
                              const isPopoverOpen =
                                deductPopoverBatchId === batch.id &&
                                !isDeductDisabled;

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
                                    <div className="inline-flex flex-col items-end gap-1.5">
                                      <div className="inline-flex overflow-hidden rounded-md border border-border bg-bg">
                                        <button
                                          type="button"
                                          disabled={isDeductDisabled}
                                          onClick={() =>
                                            void handleDeductBatch(batch, 1)
                                          }
                                          className="px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-highlight hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
                                        >
                                          {deductingBatchId === batch.id
                                            ? "Đang xuất..."
                                            : "Xuất kho (-1)"}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isDeductDisabled}
                                          aria-label="Chọn số lượng xuất lẻ"
                                          aria-expanded={isPopoverOpen}
                                          onClick={() => {
                                            setDeductPopoverBatchId((prev) =>
                                              prev === batch.id
                                                ? null
                                                : batch.id,
                                            );
                                            setCustomDeductQty(
                                              String(
                                                Math.min(
                                                  5,
                                                  batch.quantity_remaining,
                                                ),
                                              ),
                                            );
                                          }}
                                          className="border-l border-border px-1.5 py-1 text-ink-muted hover:bg-surface-highlight hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
                                        >
                                          <ChevronDown
                                            className="h-3.5 w-3.5"
                                            aria-hidden
                                          />
                                        </button>
                                      </div>

                                      {isPopoverOpen ? (
                                        <div className="flex flex-wrap items-center justify-end gap-1 rounded-md border border-border-accent bg-surface-highlight p-1.5">
                                          <button
                                            type="button"
                                            disabled={
                                              batch.quantity_remaining < 5
                                            }
                                            onClick={() =>
                                              void handleDeductBatch(batch, 5)
                                            }
                                            className="rounded border border-border-accent bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-primary-accessible hover:bg-accent disabled:opacity-40"
                                          >
                                            -5
                                          </button>
                                          <button
                                            type="button"
                                            disabled={
                                              batch.quantity_remaining < 10
                                            }
                                            onClick={() =>
                                              void handleDeductBatch(batch, 10)
                                            }
                                            className="rounded border border-border-accent bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-primary-accessible hover:bg-accent disabled:opacity-40"
                                          >
                                            -10
                                          </button>
                                          <input
                                            type="number"
                                            min={1}
                                            max={batch.quantity_remaining}
                                            step={1}
                                            aria-label="Số lượng xuất lẻ tùy chỉnh"
                                            value={customDeductQty}
                                            onChange={(e) =>
                                              setCustomDeductQty(e.target.value)
                                            }
                                            className="w-14 rounded border border-border bg-white px-1.5 py-0.5 text-center font-mono text-[11px] text-ink focus:border-primary focus:outline-none"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleDeductBatch(
                                                batch,
                                                Number(customDeductQty),
                                              )
                                            }
                                            className="rounded bg-primary-accessible px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-primary-hover"
                                          >
                                            Xuất
                                          </button>
                                        </div>
                                      ) : null}
                                    </div>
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

      {/* Modal Phiếu nhập kho nhiều thuốc (AI + hóa đơn mẫu 1 chạm) */}
      <BulkStockInModal
        key={bulkModalKey}
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        drugs={initialDrugs}
        existingBatches={batches}
        ingredientsByDrugId={ingredientsByDrugId}
        todayStr={todayStr}
        onBatchesCreated={handleBulkBatchesCreated}
      />

      {/* Modal Nhập lô thuốc lẻ (nâng cấp combobox, quy đổi đơn vị & rào chắn) */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-batch-title"
        >
          <div className="card max-h-[92vh] w-full max-w-xl overflow-y-auto border-border bg-bg p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <h2
                  id="create-batch-title"
                  className="text-lg font-bold text-ink"
                >
                  Nhập lô thuốc mới vào kho
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Hỗ trợ quy đổi Hộp/Vỉ sang đơn vị lẻ, gợi ý mã lô và kiểm tra
                  hạn dùng ngay khi nhập.
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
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
                className="mt-4 flex items-start gap-2 rounded-lg border border-critical-fg/25 bg-critical-bg px-3.5 py-2.5 text-xs font-semibold text-critical-fg"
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
                  htmlFor="batch-drug-combobox"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Chọn thuốc trong danh mục{" "}
                  <span className="text-critical-fg">*</span>
                </label>
                <DrugSearchCombobox
                  id="batch-drug-combobox"
                  drugs={initialDrugs}
                  ingredientsByDrugId={ingredientsByDrugId}
                  value={drugId}
                  onChange={handleSelectModalDrug}
                  disabled={isSubmitting}
                />
                {modalGuardrails.fieldErrors.drug_id ? (
                  <p className="mt-1 text-xs font-medium text-critical-fg">
                    {modalGuardrails.fieldErrors.drug_id}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="batch-number"
                      className="text-sm font-medium text-ink"
                    >
                      Mã lô sản xuất <span className="text-critical-fg">*</span>
                    </label>
                    {selectedModalDrug ? (
                      <button
                        type="button"
                        onClick={handleSuggestSingleBatch}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-accessible hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden />
                        <span>Gợi ý mã</span>
                      </button>
                    ) : null}
                  </div>
                  <input
                    id="batch-number"
                    type="text"
                    value={batchNumber}
                    onChange={(e) =>
                      setBatchNumber(e.target.value.toUpperCase())
                    }
                    placeholder="VD: LOT-AMLOR-2612"
                    className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
                  />
                  {modalGuardrails.fieldErrors.batch_number ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {modalGuardrails.fieldErrors.batch_number}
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
                  {modalGuardrails.fieldErrors.expiry_date &&
                  !modalGuardrails.isExpired ? (
                    <p className="mt-1 text-xs font-medium text-critical-fg">
                      {modalGuardrails.fieldErrors.expiry_date}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Bộ chuyển đổi đơn vị Nhập lẻ / Hộp-Vỉ */}
              <div className="space-y-3 rounded-xl border border-border bg-bg-subtle p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">
                    Quy đổi đơn vị nhập kho
                  </span>
                  <div
                    role="group"
                    aria-label="Chọn đơn vị nhập"
                    className="inline-flex overflow-hidden rounded-lg border border-border bg-bg p-0.5 text-xs font-semibold"
                  >
                    <button
                      type="button"
                      onClick={() => setUnitMode("UNIT")}
                      className={`rounded-md px-3 py-1 transition-colors ${
                        unitMode === "UNIT"
                          ? "bg-primary-accessible text-white"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      Nhập lẻ ({selectedModalDrug?.unit ?? "đv"})
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnitMode("PACK")}
                      className={`rounded-md px-3 py-1 transition-colors ${
                        unitMode === "PACK"
                          ? "bg-primary-accessible text-white"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      Nhập theo Hộp/Vỉ
                    </button>
                  </div>
                </div>

                {unitMode === "UNIT" ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="batch-qty"
                        className="mb-1 block text-xs font-semibold text-ink-muted"
                      >
                        Số lượng nhập ({selectedModalDrug?.unit ?? "đơn vị"}){" "}
                        <span className="text-critical-fg">*</span>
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
                    </div>

                    <div>
                      <label
                        htmlFor="batch-cost"
                        className="mb-1 flex items-center justify-between text-xs font-semibold text-ink-muted"
                      >
                        <span>
                          Giá nhập / {selectedModalDrug?.unit ?? "đơn vị"} (VND){" "}
                          <span className="text-critical-fg">*</span>
                        </span>
                        {costFromHistory ? (
                          <span className="text-[10px] font-medium text-primary-accessible">
                            Giá nhập gần nhất
                          </span>
                        ) : null}
                      </label>
                      <input
                        id="batch-cost"
                        type="number"
                        min={0}
                        step={100}
                        value={costPrice}
                        onChange={(e) => {
                          setCostEditedManually(true);
                          setCostFromHistory(false);
                          setCostPrice(e.target.value);
                        }}
                        className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="batch-packs"
                          className="mb-1 block text-xs font-semibold text-ink-muted"
                        >
                          Số hộp/vỉ <span className="text-critical-fg">*</span>
                        </label>
                        <input
                          id="batch-packs"
                          type="number"
                          min={1}
                          step={1}
                          value={packCount}
                          onChange={(e) => setPackCount(e.target.value)}
                          className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="batch-per-pack"
                          className="mb-1 block text-xs font-semibold text-ink-muted"
                        >
                          Quy cách ({selectedModalDrug?.unit ?? "đv"}/hộp){" "}
                          <span className="text-critical-fg">*</span>
                        </label>
                        <input
                          id="batch-per-pack"
                          type="number"
                          min={1}
                          step={1}
                          value={unitsPerPack}
                          onChange={(e) => setUnitsPerPack(e.target.value)}
                          className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="batch-pack-cost"
                          className="mb-1 block text-xs font-semibold text-ink-muted"
                        >
                          Giá mỗi hộp (VND){" "}
                          <span className="text-critical-fg">*</span>
                        </label>
                        <input
                          id="batch-pack-cost"
                          type="number"
                          min={0}
                          step={1000}
                          value={costPerPack}
                          onChange={(e) => {
                            setCostEditedManually(true);
                            setCostFromHistory(false);
                            setCostPerPack(e.target.value);
                          }}
                          className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-ink-muted">
                        Quy cách nhanh:
                      </span>
                      {PACK_SIZE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setUnitsPerPack(String(preset))}
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                            unitsPerPack === String(preset)
                              ? "border-primary-accessible bg-primary-accessible text-white"
                              : "border-border bg-bg text-ink-muted hover:text-ink"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>

                    <div className="rounded-lg border border-border-accent bg-surface-highlight px-3 py-2 text-xs text-ink">
                      Tổng nhập kho:{" "}
                      <strong className="font-mono text-primary-accessible">
                        {formatNumberVi(modalConverted.totalUnits)}{" "}
                        {selectedModalDrug?.unit ?? "đơn vị"}
                      </strong>{" "}
                      · Đơn giá lẻ:{" "}
                      <strong className="font-mono">
                        {formatVnd(modalConverted.unitCost)}
                      </strong>
                      /{selectedModalDrug?.unit ?? "đv"} · Thành tiền:{" "}
                      <strong className="font-mono">
                        {formatVnd(modalConverted.lineTotalCost)}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Rào chắn đỏ (chặn cứng lô hết hạn) */}
              {modalGuardrails.isExpired ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-critical-fg/30 bg-critical-bg px-3.5 py-2.5 text-xs font-bold text-critical-fg"
                >
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>
                    Lô thuốc đã hết hạn sử dụng — không được phép nhập kho
                    {modalGuardrails.daysLeft !== null
                      ? ` (quá hạn ${Math.abs(modalGuardrails.daysLeft)} ngày)`
                      : ""}
                    .
                  </span>
                </div>
              ) : null}

              {/* Cảnh báo vàng (cận hạn / giá nhập >= giá bán) */}
              {modalGuardrails.warnings.length > 0 ? (
                <div
                  role="status"
                  className="space-y-1 rounded-lg border border-warning-fg/30 bg-warning-bg px-3.5 py-2.5 text-xs font-semibold text-warning-fg"
                >
                  {modalGuardrails.warnings.map((warn) => (
                    <p key={warn} className="flex items-start gap-1.5">
                      <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        aria-hidden
                      />
                      <span>{warn}</span>
                    </p>
                  ))}
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-border bg-bg px-4 py-2 text-sm font-semibold text-ink hover:bg-bg-subtle"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !modalGuardrails.canSubmit}
                  className="btn-primary px-5 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? "Đang lưu..." : "Xác nhận nhập lô"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
      </div>

      {/* Xem trước phiếu in chuẩn A4 (no-print) */}
      <InventoryVoucherPreviewModal
        clinic={clinicInfo}
        voucher={activeVoucher}
        onClose={() => setActiveVoucher(null)}
      />

      {/* Bản in A4 sạch (chỉ hiện khi window.print()) */}
      <InventoryVoucherPrintSheet
        clinic={clinicInfo}
        voucher={activeVoucher}
      />
    </>
  );
}
