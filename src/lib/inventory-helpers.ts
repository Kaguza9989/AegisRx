import { formatVnd } from "@/lib/format-vi";
import type { Drug, InventoryBatch } from "@/lib/types";

export const LOW_STOCK_THRESHOLD = 30;
export const PACK_SIZE_PRESETS = [10, 20, 30, 50, 100] as const;
export const BATCH_NUMBER_REGEX = /^[A-Za-z0-9._-]+$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type UnitInputMode = "UNIT" | "PACK";

export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function diffDaysFromToday(
  expiryDateStr: string,
  todayStr: string,
): number {
  const expMs = Date.parse(`${expiryDateStr}T00:00:00Z`);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  return Math.round((expMs - todayMs) / (1000 * 60 * 60 * 24));
}

export function addDaysToDateStr(
  baseDateStr: string,
  offsetDays: number,
): string {
  const baseMs = Date.parse(`${baseDateStr}T00:00:00Z`);
  if (Number.isNaN(baseMs)) return baseDateStr;
  const d = new Date(baseMs);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function sanitizeBatchNumber(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function suggestBatchNumber(
  drugCode: string,
  todayStr: string,
  reservedBatchNumbers: Iterable<string> = [],
): string {
  const cleanCode = (drugCode || "THUOC")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 18);
  const seg = cleanCode || "THUOC";
  const yymm =
    todayStr.length >= 7
      ? `${todayStr.slice(2, 4)}${todayStr.slice(5, 7)}`
      : "2612";
  const base = `LOT-${seg}-${yymm}`;

  const taken = new Set<string>();
  for (const b of reservedBatchNumbers) {
    if (b && b.trim()) taken.add(b.trim().toUpperCase());
  }

  if (!taken.has(base)) {
    return base;
  }

  for (let seq = 2; seq < 999; seq += 1) {
    const candidate = `${base}-${String(seq).padStart(2, "0")}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }

  return `${base}-${Date.now().toString().slice(-4)}`;
}

export function getLatestOrEstimatedUnitCost(
  drug: Drug,
  existingBatches: InventoryBatch[],
): { unitCost: number; isFromHistory: boolean } {
  const matches = existingBatches
    .filter((b) => b.drug_id === drug.id && Number(b.cost_price) > 0)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  if (matches.length > 0) {
    return {
      unitCost: Math.round(Number(matches[0].cost_price)),
      isFromHistory: true,
    };
  }

  return {
    unitCost: Math.max(500, Math.round(Number(drug.unit_price) * 0.7)),
    isFromHistory: false,
  };
}

export interface ConvertedStockInResult {
  totalUnits: number;
  unitCost: number;
  lineTotalCost: number;
  validNumbers: boolean;
  quantityError: string | null;
  costError: string | null;
}

export function computeConvertedStockIn(params: {
  mode: UnitInputMode;
  unitQuantity: string;
  unitCostPrice: string;
  packCount: string;
  unitsPerPack: string;
  costPerPack: string;
}): ConvertedStockInResult {
  if (params.mode === "UNIT") {
    const rawQty = params.unitQuantity.trim();
    const rawCost = params.unitCostPrice.trim();
    const qty = rawQty === "" ? NaN : Number(rawQty);
    const cost = rawCost === "" ? NaN : Number(rawCost);

    const qtyValid = Number.isInteger(qty) && qty >= 1 && qty <= 1_000_000;
    const costValid = Number.isFinite(cost) && cost >= 0 && cost <= 1_000_000_000;

    const totalUnits = qtyValid ? qty : 0;
    const unitCost = costValid ? Math.round(cost) : 0;

    return {
      totalUnits,
      unitCost,
      lineTotalCost: totalUnits * unitCost,
      validNumbers: qtyValid && costValid,
      quantityError: qtyValid ? null : "Số lượng nhập phải là số nguyên lớn hơn 0.",
      costError: costValid ? null : "Giá nhập không được nhỏ hơn 0.",
    };
  }

  const rawPacks = params.packCount.trim();
  const rawPerPack = params.unitsPerPack.trim();
  const rawPackCost = params.costPerPack.trim();

  const packs = rawPacks === "" ? NaN : Number(rawPacks);
  const perPack = rawPerPack === "" ? NaN : Number(rawPerPack);
  const packPrice = rawPackCost === "" ? NaN : Number(rawPackCost);

  const packsValid = Number.isInteger(packs) && packs >= 1 && packs <= 100_000;
  const perPackValid =
    Number.isInteger(perPack) && perPack >= 1 && perPack <= 10_000;
  const packPriceValid =
    Number.isFinite(packPrice) && packPrice >= 0 && packPrice <= 1_000_000_000;

  const totalUnits = packsValid && perPackValid ? packs * perPack : 0;
  const totalOverflow = totalUnits > 1_000_000;
  const unitCost =
    packPriceValid && perPackValid && perPack > 0
      ? Math.round(packPrice / perPack)
      : 0;
  const lineTotalCost =
    packsValid && packPriceValid ? packs * Math.round(packPrice) : 0;

  let quantityError: string | null = null;
  if (!packsValid) {
    quantityError = "Số hộp/vỉ phải là số nguyên lớn hơn 0.";
  } else if (!perPackValid) {
    quantityError = "Quy cách đơn vị/hộp phải là số nguyên lớn hơn 0.";
  } else if (totalOverflow) {
    quantityError = "Tổng số lượng quy đổi vượt tối đa 1.000.000 đơn vị.";
  }

  const costError = packPriceValid
    ? null
    : "Giá nhập mỗi hộp/vỉ không được nhỏ hơn 0.";

  return {
    totalUnits: totalOverflow ? 0 : totalUnits,
    unitCost,
    lineTotalCost,
    validNumbers:
      packsValid && perPackValid && packPriceValid && !totalOverflow,
    quantityError,
    costError,
  };
}

export interface StockInGuardrailResult {
  errors: string[];
  warnings: string[];
  fieldErrors: {
    drug_id?: string;
    batch_number?: string;
    expiry_date?: string;
    quantity?: string;
    cost_price?: string;
  };
  daysLeft: number | null;
  isExpired: boolean;
  isNearExpiry: boolean;
  isCostAtOrAboveSell: boolean;
  canSubmit: boolean;
}

export function evaluateStockInGuardrails(params: {
  drug: Drug | null | undefined;
  batchNumber: string;
  expiryDate: string;
  converted: ConvertedStockInResult;
  todayStr: string;
  duplicateBatchNumbers?: Iterable<string>;
}): StockInGuardrailResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fieldErrors: StockInGuardrailResult["fieldErrors"] = {};

  if (!params.drug) {
    const msg = "Vui lòng chọn thuốc trong danh mục.";
    errors.push(msg);
    fieldErrors.drug_id = msg;
  }

  const trimmedBatch = params.batchNumber.trim().toUpperCase();
  if (
    trimmedBatch.length < 2 ||
    trimmedBatch.length > 64 ||
    !BATCH_NUMBER_REGEX.test(trimmedBatch)
  ) {
    const msg =
      "Vui lòng nhập mã lô hợp lệ (ít nhất 2 ký tự chữ không dấu, số, '-', '_', '.').";
    errors.push(msg);
    fieldErrors.batch_number = msg;
  } else if (params.duplicateBatchNumbers) {
    const dupSet = new Set<string>();
    for (const b of params.duplicateBatchNumbers) {
      if (b && b.trim()) dupSet.add(b.trim().toUpperCase());
    }
    if (dupSet.has(trimmedBatch)) {
      const msg =
        "Mã lô này đã tồn tại cho thuốc đã chọn hoặc bị trùng dòng trong phiếu.";
      errors.push(msg);
      fieldErrors.batch_number = msg;
    }
  }

  let daysLeft: number | null = null;
  let isExpired = false;
  let isNearExpiry = false;

  const trimmedExpiry = params.expiryDate.trim();
  if (
    !ISO_DATE_REGEX.test(trimmedExpiry) ||
    Number.isNaN(Date.parse(`${trimmedExpiry}T00:00:00Z`))
  ) {
    const msg = "Vui lòng chọn hạn sử dụng hợp lệ.";
    errors.push(msg);
    fieldErrors.expiry_date = msg;
  } else {
    daysLeft = diffDaysFromToday(trimmedExpiry, params.todayStr);
    if (daysLeft < 0) {
      isExpired = true;
      const msg = "Lô thuốc đã hết hạn sử dụng — không được phép nhập kho";
      errors.push(msg);
      fieldErrors.expiry_date = msg;
    } else if (daysLeft < 30) {
      isNearExpiry = true;
      warnings.push(
        `Lô cận hạn — kiểm tra kỹ trước khi nhập (còn ${daysLeft} ngày)`,
      );
    }
  }

  if (params.converted.quantityError) {
    errors.push(params.converted.quantityError);
    fieldErrors.quantity = params.converted.quantityError;
  } else if (params.converted.totalUnits < 1) {
    const msg = "Số lượng nhập phải lớn hơn 0.";
    errors.push(msg);
    fieldErrors.quantity = msg;
  }

  if (params.converted.costError) {
    errors.push(params.converted.costError);
    fieldErrors.cost_price = params.converted.costError;
  } else if (params.converted.unitCost < 0) {
    const msg = "Giá nhập không được nhỏ hơn 0.";
    errors.push(msg);
    fieldErrors.cost_price = msg;
  }

  const sellingPrice = Number(params.drug?.unit_price ?? 0);
  const isCostAtOrAboveSell = Boolean(
    params.drug &&
      sellingPrice > 0 &&
      !params.converted.costError &&
      params.converted.unitCost >= sellingPrice,
  );
  if (isCostAtOrAboveSell) {
    warnings.push(
      `Cảnh báo: Giá nhập đang cao hơn hoặc bằng giá bán (${formatVnd(params.converted.unitCost)} ≥ ${formatVnd(sellingPrice)})`,
    );
  }

  return {
    errors,
    warnings,
    fieldErrors,
    daysLeft,
    isExpired,
    isNearExpiry,
    isCostAtOrAboveSell,
    canSubmit: errors.length === 0,
  };
}
