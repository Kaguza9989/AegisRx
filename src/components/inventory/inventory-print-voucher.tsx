"use client";

import { useEffect } from "react";
import { Printer, X } from "lucide-react";

import {
  formatDateTimeVi,
  formatDateVi,
  formatNumberVi,
  formatVnd,
} from "@/lib/format-vi";

export interface InventoryClinicPrintInfo {
  name: string;
  address: string;
  phone: string;
  operatingLicenseNumber: string;
  gppCertificateNumber: string;
  pharmacistCertificateNumber: string;
}

export interface StockInVoucherLine {
  brandName: string;
  drugCode: string;
  batchNumber: string;
  expiryDate: string;
  unit: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface StockOutVoucherData {
  brandName: string;
  drugCode: string;
  batchNumber: string;
  fefoLabel: string;
  expiryDate: string;
  unit: string;
  quantityDeducted: number;
  quantityRemaining: number;
  unitCost: number;
  lineTotal: number;
}

export interface ExpiredAuditVoucherLine {
  brandName: string;
  drugCode: string;
  batchNumber: string;
  expiryDate: string;
  daysOverdue: number;
  unit: string;
  quantityRemaining: number;
  unitCost: number;
  estimatedLoss: number;
}

export type InventoryPrintVoucher =
  | {
      kind: "STOCK_IN";
      voucherCode: string;
      createdAtIso: string;
      lines: StockInVoucherLine[];
      note?: string;
    }
  | {
      kind: "STOCK_OUT";
      voucherCode: string;
      createdAtIso: string;
      item: StockOutVoucherData;
      note?: string;
    }
  | {
      kind: "EXPIRED_AUDIT";
      voucherCode: string;
      createdAtIso: string;
      lines: ExpiredAuditVoucherLine[];
    };

const DIGITS_VI = [
  "không",
  "một",
  "hai",
  "ba",
  "bốn",
  "năm",
  "sáu",
  "bảy",
  "tám",
  "chín",
];

function readThreeDigitsVi(num: number, showZeroHundred: boolean): string {
  const h = Math.floor(num / 100);
  const t = Math.floor((num % 100) / 10);
  const u = num % 10;
  const parts: string[] = [];

  if (h > 0 || showZeroHundred) {
    parts.push(`${DIGITS_VI[h]} trăm`);
  }

  if (t > 1) {
    parts.push(`${DIGITS_VI[t]} mươi`);
    if (u === 1) parts.push("mốt");
    else if (u === 4) parts.push("tư");
    else if (u === 5) parts.push("lăm");
    else if (u > 0) parts.push(DIGITS_VI[u]);
  } else if (t === 1) {
    parts.push("mười");
    if (u === 5) parts.push("lăm");
    else if (u > 0) parts.push(DIGITS_VI[u]);
  } else if (t === 0 && u > 0) {
    if (parts.length > 0) parts.push("lẻ");
    parts.push(DIGITS_VI[u]);
  }

  return parts.join(" ");
}

function formatVndInWordsVi(amount: number): string {
  const rounded = Math.max(0, Math.round(amount));
  if (rounded === 0) return "Không đồng";

  const units = ["", "nghìn", "triệu", "tỷ"];
  const groups: number[] = [];
  let n = rounded;
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const val = groups[i];
    if (val === 0) continue;
    const isLeading = i === groups.length - 1;
    const chunk = readThreeDigitsVi(val, !isLeading);
    const label = units[i] ?? "";
    parts.push(label ? `${chunk} ${label}` : chunk);
  }

  const sentence = `${parts.join(" ")} đồng`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function VoucherDocumentBody({
  clinic,
  voucher,
}: {
  clinic: InventoryClinicPrintInfo;
  voucher: InventoryPrintVoucher;
}) {
  const title =
    voucher.kind === "STOCK_IN"
      ? "PHIẾU NHẬP KHO THUỐC"
      : voucher.kind === "STOCK_OUT"
        ? "PHIẾU XUẤT KHO THUỐC"
        : "BIÊN BẢN KIỂM KÊ THUỐC HẾT HẠN";

  const subtitle =
    voucher.kind === "STOCK_IN"
      ? "Nhập lô thuốc theo dõi hạn sử dụng (FEFO)"
      : voucher.kind === "STOCK_OUT"
        ? "Xuất lẻ từ lô còn hạn theo nguyên tắc FEFO"
        : "Đề xuất cách ly và tiêu hủy theo quy trình Thực hành tốt nhà thuốc (GPP)";

  const totalAmount =
    voucher.kind === "STOCK_IN"
      ? voucher.lines.reduce((sum, l) => sum + l.lineTotal, 0)
      : voucher.kind === "STOCK_OUT"
        ? voucher.item.lineTotal
        : voucher.lines.reduce((sum, l) => sum + l.estimatedLoss, 0);

  const totalQuantity =
    voucher.kind === "STOCK_IN"
      ? voucher.lines.reduce((sum, l) => sum + l.quantity, 0)
      : voucher.kind === "STOCK_OUT"
        ? voucher.item.quantityDeducted
        : voucher.lines.reduce((sum, l) => sum + l.quantityRemaining, 0);

  return (
    <article className="bg-white text-ink">
      {/* Đầu trang thông tin phòng khám */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-ink pb-3">
        <div className="space-y-0.5">
          <p className="text-sm font-bold uppercase text-ink">
            {clinic.name || "Phòng khám & Nhà thuốc AegisRx"}
          </p>
          <p className="text-xs text-ink-muted">
            Địa chỉ: {clinic.address || "TP. Hồ Chí Minh"}
          </p>
          <p className="text-xs text-ink-muted">
            Điện thoại: {clinic.phone || "—"}
          </p>
          <p className="text-xs text-ink-muted">
            Giấy phép HĐ:{" "}
            <strong className="font-mono text-ink">
              {clinic.operatingLicenseNumber || "—"}
            </strong>
            {clinic.gppCertificateNumber ? (
              <>
                {" "}
                · Số GPP:{" "}
                <strong className="font-mono text-ink">
                  {clinic.gppCertificateNumber}
                </strong>
              </>
            ) : null}
          </p>
        </div>

        <div className="text-right text-xs">
          <p className="font-semibold uppercase text-ink-muted">Số chứng từ</p>
          <p className="font-mono text-sm font-bold text-ink">
            {voucher.voucherCode}
          </p>
          <p className="mt-0.5 text-ink-muted">
            Thời điểm: {formatDateTimeVi(voucher.createdAtIso)}
          </p>
        </div>
      </div>

      {/* Tiêu đề chứng từ */}
      <div className="my-5 text-center">
        <h1 className="text-xl font-bold uppercase tracking-wide text-ink">
          {title}
        </h1>
        <p className="mt-1 text-xs italic text-ink-muted">{subtitle}</p>
      </div>

      {/* Bảng nội dung theo từng loại phiếu */}
      {voucher.kind === "STOCK_IN" ? (
        <table className="w-full border-collapse border border-ink text-left text-xs">
          <thead>
            <tr className="bg-bg-subtle">
              <th className="border border-ink px-2 py-2 text-center">STT</th>
              <th className="border border-ink px-2.5 py-2">Tên thuốc</th>
              <th className="border border-ink px-2 py-2 text-center">Mã lô</th>
              <th className="border border-ink px-2 py-2 text-center">HSD</th>
              <th className="border border-ink px-2 py-2 text-center">ĐVT</th>
              <th className="border border-ink px-2 py-2 text-right">SL</th>
              <th className="border border-ink px-2.5 py-2 text-right">
                Đơn giá nhập
              </th>
              <th className="border border-ink px-2.5 py-2 text-right">
                Thành tiền
              </th>
            </tr>
          </thead>
          <tbody>
            {voucher.lines.map((line, idx) => (
              <tr key={`${line.batchNumber}-${idx}`}>
                <td className="border border-ink px-2 py-2 text-center">
                  {idx + 1}
                </td>
                <td className="border border-ink px-2.5 py-2">
                  <span className="font-semibold text-ink">
                    {line.brandName}
                  </span>
                  <span className="ml-1.5 font-mono text-[10px] text-ink-muted">
                    ({line.drugCode})
                  </span>
                </td>
                <td className="border border-ink px-2 py-2 text-center font-mono font-semibold">
                  {line.batchNumber}
                </td>
                <td className="border border-ink px-2 py-2 text-center font-mono">
                  {formatDateVi(line.expiryDate)}
                </td>
                <td className="border border-ink px-2 py-2 text-center">
                  {line.unit}
                </td>
                <td className="border border-ink px-2 py-2 text-right font-mono font-semibold">
                  {formatNumberVi(line.quantity)}
                </td>
                <td className="border border-ink px-2.5 py-2 text-right font-mono">
                  {formatVnd(line.unitCost)}
                </td>
                <td className="border border-ink px-2.5 py-2 text-right font-mono font-semibold">
                  {formatVnd(line.lineTotal)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-bg-subtle font-bold">
              <td
                colSpan={5}
                className="border border-ink px-2.5 py-2 text-right uppercase"
              >
                Tổng cộng ({voucher.lines.length} lô)
              </td>
              <td className="border border-ink px-2 py-2 text-right font-mono">
                {formatNumberVi(totalQuantity)}
              </td>
              <td className="border border-ink px-2.5 py-2" />
              <td className="border border-ink px-2.5 py-2 text-right font-mono">
                {formatVnd(totalAmount)}
              </td>
            </tr>
          </tfoot>
        </table>
      ) : null}

      {voucher.kind === "STOCK_OUT" ? (
        <div className="space-y-3">
          <table className="w-full border-collapse border border-ink text-left text-xs">
            <thead>
              <tr className="bg-bg-subtle">
                <th className="border border-ink px-2 py-2 text-center">STT</th>
                <th className="border border-ink px-2.5 py-2">Tên thuốc</th>
                <th className="border border-ink px-2 py-2 text-center">
                  Mã lô FEFO
                </th>
                <th className="border border-ink px-2 py-2 text-center">HSD</th>
                <th className="border border-ink px-2 py-2 text-center">ĐVT</th>
                <th className="border border-ink px-2 py-2 text-right">
                  SL xuất
                </th>
                <th className="border border-ink px-2 py-2 text-right">
                  Tồn còn lại
                </th>
                <th className="border border-ink px-2.5 py-2 text-right">
                  Giá vốn
                </th>
                <th className="border border-ink px-2.5 py-2 text-right">
                  Thành tiền
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-ink px-2 py-2 text-center">1</td>
                <td className="border border-ink px-2.5 py-2">
                  <span className="font-semibold text-ink">
                    {voucher.item.brandName}
                  </span>
                  <span className="ml-1.5 font-mono text-[10px] text-ink-muted">
                    ({voucher.item.drugCode})
                  </span>
                </td>
                <td className="border border-ink px-2 py-2 text-center font-mono font-semibold">
                  {voucher.item.batchNumber}
                  <span className="block text-[10px] font-normal text-ink-muted">
                    {voucher.item.fefoLabel}
                  </span>
                </td>
                <td className="border border-ink px-2 py-2 text-center font-mono">
                  {formatDateVi(voucher.item.expiryDate)}
                </td>
                <td className="border border-ink px-2 py-2 text-center">
                  {voucher.item.unit}
                </td>
                <td className="border border-ink px-2 py-2 text-right font-mono font-bold">
                  {formatNumberVi(voucher.item.quantityDeducted)}
                </td>
                <td className="border border-ink px-2 py-2 text-right font-mono">
                  {formatNumberVi(voucher.item.quantityRemaining)}
                </td>
                <td className="border border-ink px-2.5 py-2 text-right font-mono">
                  {formatVnd(voucher.item.unitCost)}
                </td>
                <td className="border border-ink px-2.5 py-2 text-right font-mono font-semibold">
                  {formatVnd(voucher.item.lineTotal)}
                </td>
              </tr>
            </tbody>
          </table>

          <p className="text-xs text-ink-muted">
            Thời điểm xuất kho:{" "}
            <strong className="font-mono text-ink">
              {formatDateTimeVi(voucher.createdAtIso)}
            </strong>{" "}
            · Lý do: Xuất lẻ trực tiếp từ lô thuốc còn hạn sử dụng.
          </p>
        </div>
      ) : null}

      {voucher.kind === "EXPIRED_AUDIT" ? (
        <div className="space-y-3">
          <p className="text-xs leading-5 text-ink">
            Hôm nay, ngày{" "}
            <strong>{formatDateVi(voucher.createdAtIso)}</strong>, tại{" "}
            <strong>{clinic.name}</strong> tiến hành kiểm kê và niêm phong các
            lô thuốc đã quá hạn sử dụng, đã được hệ thống AegisRx tự động{" "}
            <strong>khóa xuất kho tuyệt đối</strong>:
          </p>

          <table className="w-full border-collapse border border-ink text-left text-xs">
            <thead>
              <tr className="bg-bg-subtle">
                <th className="border border-ink px-2 py-2 text-center">STT</th>
                <th className="border border-ink px-2.5 py-2">Tên thuốc</th>
                <th className="border border-ink px-2 py-2 text-center">Mã lô</th>
                <th className="border border-ink px-2 py-2 text-center">HSD</th>
                <th className="border border-ink px-2 py-2 text-center">
                  Quá hạn
                </th>
                <th className="border border-ink px-2 py-2 text-center">ĐVT</th>
                <th className="border border-ink px-2 py-2 text-right">
                  SL tồn khóa
                </th>
                <th className="border border-ink px-2.5 py-2 text-right">
                  Đơn giá nhập
                </th>
                <th className="border border-ink px-2.5 py-2 text-right">
                  Thiệt hại ước tính
                </th>
              </tr>
            </thead>
            <tbody>
              {voucher.lines.map((line, idx) => (
                <tr key={`${line.batchNumber}-${idx}`}>
                  <td className="border border-ink px-2 py-2 text-center">
                    {idx + 1}
                  </td>
                  <td className="border border-ink px-2.5 py-2">
                    <span className="font-semibold text-ink">
                      {line.brandName}
                    </span>
                    <span className="ml-1.5 font-mono text-[10px] text-ink-muted">
                      ({line.drugCode})
                    </span>
                  </td>
                  <td className="border border-ink px-2 py-2 text-center font-mono font-semibold">
                    {line.batchNumber}
                  </td>
                  <td className="border border-ink px-2 py-2 text-center font-mono">
                    {formatDateVi(line.expiryDate)}
                  </td>
                  <td className="border border-ink px-2 py-2 text-center font-mono">
                    {line.daysOverdue} ngày
                  </td>
                  <td className="border border-ink px-2 py-2 text-center">
                    {line.unit}
                  </td>
                  <td className="border border-ink px-2 py-2 text-right font-mono font-semibold">
                    {formatNumberVi(line.quantityRemaining)}
                  </td>
                  <td className="border border-ink px-2.5 py-2 text-right font-mono">
                    {formatVnd(line.unitCost)}
                  </td>
                  <td className="border border-ink px-2.5 py-2 text-right font-mono font-semibold">
                    {formatVnd(line.estimatedLoss)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-bg-subtle font-bold">
                <td
                  colSpan={6}
                  className="border border-ink px-2.5 py-2 text-right uppercase"
                >
                  Tổng cộng ({voucher.lines.length} lô quá hạn)
                </td>
                <td className="border border-ink px-2 py-2 text-right font-mono">
                  {formatNumberVi(totalQuantity)}
                </td>
                <td className="border border-ink px-2.5 py-2" />
                <td className="border border-ink px-2.5 py-2 text-right font-mono">
                  {formatVnd(totalAmount)}
                </td>
              </tr>
            </tfoot>
          </table>

          <p className="border border-ink bg-bg-subtle/60 p-2.5 text-xs leading-5">
            <strong>Kết luận &amp; Đề xuất xử lý (GPP):</strong> Toàn bộ{" "}
            <strong>{voucher.lines.length} lô</strong> trên đã được tách biệt
            khỏi khu vực cấp phát, dán nhãn &ldquo;CHỜ HỦY — HẾT HẠN SỬ
            DỤNG&rdquo; và đề xuất tiêu hủy qua đơn vị xử lý chất thải y tế có
            chức năng theo đúng quy định Bộ Y tế.
          </p>
        </div>
      ) : null}

      {/* Tổng tiền bằng chữ */}
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs">
        <p>
          {voucher.kind === "EXPIRED_AUDIT"
            ? "Tổng giá trị thiệt hại ước tính (bằng chữ):"
            : "Tổng số tiền (bằng chữ):"}{" "}
          <strong className="italic">{formatVndInWordsVi(totalAmount)}</strong>
        </p>
        {voucher.kind !== "EXPIRED_AUDIT" && voucher.note ? (
          <p className="text-ink-muted">Ghi chú: {voucher.note}</p>
        ) : null}
      </div>

      {/* 3 cột ký xác nhận chuẩn phòng khám / GPP */}
      <div className="mt-8 grid grid-cols-3 gap-4 text-center text-xs">
        <div>
          <p className="font-bold uppercase">
            {voucher.kind === "STOCK_IN"
              ? "Người giao hàng"
              : voucher.kind === "STOCK_OUT"
                ? "Người nhận"
                : "Thủ kho kiểm kê"}
          </p>
          <p className="mt-0.5 italic text-ink-muted">(Ký, ghi rõ họ tên)</p>
          <div className="h-16" />
        </div>

        <div>
          <p className="font-bold uppercase">
            {voucher.kind === "STOCK_IN"
              ? "Thủ kho"
              : voucher.kind === "STOCK_OUT"
                ? "Thủ kho xuất thuốc"
                : "Dược sĩ phụ trách chuyên môn"}
          </p>
          <p className="mt-0.5 italic text-ink-muted">(Ký, ghi rõ họ tên)</p>
          <div className="h-16" />
          {voucher.kind === "EXPIRED_AUDIT" &&
          clinic.pharmacistCertificateNumber ? (
            <p className="font-mono text-[10px] text-ink-muted">
              CCHN-D: {clinic.pharmacistCertificateNumber}
            </p>
          ) : null}
        </div>

        <div>
          <p className="font-bold uppercase">
            {voucher.kind === "EXPIRED_AUDIT"
              ? "Trưởng cơ sở phê duyệt hủy"
              : "Phụ trách chuyên môn"}
          </p>
          <p className="mt-0.5 italic text-ink-muted">(Ký, đóng dấu nếu có)</p>
          <div className="h-16" />
          {voucher.kind !== "EXPIRED_AUDIT" &&
          clinic.pharmacistCertificateNumber ? (
            <p className="font-mono text-[10px] text-ink-muted">
              CCHN-D: {clinic.pharmacistCertificateNumber}
            </p>
          ) : null}
        </div>
      </div>

      <p className="mt-6 border-t border-border pt-2 text-center text-[10px] text-ink-muted">
        Chứng từ được khởi tạo từ hệ thống quản lý kê đơn an toàn &amp; kho FEFO
        AegisRx · {formatDateTimeVi(voucher.createdAtIso)}
      </p>
    </article>
  );
}

export function InventoryVoucherPreviewModal({
  clinic,
  voucher,
  onClose,
}: {
  clinic: InventoryClinicPrintInfo;
  voucher: InventoryPrintVoucher | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!voucher) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, voucher]);

  if (!voucher) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-3 sm:p-5 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Xem trước phiếu in kho thuốc"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-bg-subtle px-5 py-3.5">
          <div>
            <p className="text-sm font-bold text-ink">
              Xem trước bản in chuẩn A4 ({voucher.voucherCode})
            </p>
            <p className="text-xs text-ink-muted">
              Khi bấm in, hệ thống sẽ tự động ẩn thanh điều hướng và nút thừa để
              in/lưu PDF sạch đẹp.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-primary min-h-[40px] px-4 py-2 text-xs sm:text-sm"
            >
              <Printer className="h-4 w-4" aria-hidden />
              <span>In ngay / Lưu PDF (A4)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng bản xem trước"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-border-strong bg-white p-2 text-ink-muted hover:bg-bg-subtle hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-bg-subtle p-4 sm:p-6">
          <div className="mx-auto max-w-[794px] rounded-md border border-border bg-white p-6 shadow-sm sm:p-8">
            <VoucherDocumentBody clinic={clinic} voucher={voucher} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function InventoryVoucherPrintSheet({
  clinic,
  voucher,
}: {
  clinic: InventoryClinicPrintInfo;
  voucher: InventoryPrintVoucher | null;
}) {
  if (!voucher) return null;

  return (
    <section
      aria-label="Bản in chứng từ kho thuốc"
      className="hidden bg-white p-4 text-ink print:block"
    >
      <VoucherDocumentBody clinic={clinic} voucher={voucher} />
    </section>
  );
}
