export interface InventoryReportRow {
  stt: number;
  drugCode: string;
  brandName: string;
  activeIngredients: string;
  batchNumber: string;
  expiryDateVi: string;
  daysLeft: number;
  quantityRemaining: number;
  quantityInitial: number;
  unit: string;
  costPrice: number;
  stockValue: number;
  sellingPrice: number;
  fefoStatus: string;
  rowTone: "EXPIRED" | "NEAR_EXPIRY" | "GOOD" | "EMPTY";
}

export const INVENTORY_REPORT_HEADERS = [
  "STT",
  "Mã thuốc",
  "Tên thuốc",
  "Hoạt chất",
  "Mã lô",
  "Hạn sử dụng (DD/MM/YYYY)",
  "Còn lại (ngày)",
  "Tồn kho",
  "Nhập ban đầu",
  "Đơn vị",
  "Giá nhập (VNĐ)",
  "Giá trị tồn kho (VNĐ)",
  "Giá bán (VNĐ)",
  "Trạng thái FEFO",
] as const;

const COLUMN_WIDTHS = [
  6, 16, 28, 30, 18, 22, 14, 12, 14, 10, 16, 20, 16, 28,
] as const;

const TEXT_ENCODER = new TextEncoder();

// Bảng CRC-32 chuẩn IEEE 802.3 cho định dạng ZIP / XLSX
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function buildStoredZip(entries: ZipEntry[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  // Mốc thời gian DOS hợp lệ (2026-12-23 00:00:00)
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 23;

  for (const entry of entries) {
    const nameBytes = TEXT_ENCODER.encode(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed to extract
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // STORE (no compression)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk number
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + endRecord.length;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    result.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    result.set(part, pos);
    pos += part.length;
  }
  result.set(endRecord, pos);
  return result;
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLetter(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function textCell(ref: string, value: string, styleIdx: number): string {
  return `<c r="${ref}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function numCell(ref: string, value: number, styleIdx: number): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  return `<c r="${ref}" s="${styleIdx}"><v>${safeVal}</v></c>`;
}

/*
 * Chỉ mục style (cellXfs) trong xl/styles.xml:
 * 0: Mặc định
 * 1: Tiêu đề báo cáo (đậm, 14pt, xanh y tế #0369A1)
 * 2: Phụ đề (nghiêng, 10pt, xám #475569)
 * 3: Tiêu đề cột bảng (nền #0369A1, chữ trắng đậm, viền #CBD5E1, wrap, căn giữa)
 * 4: Dữ liệu text thường (viền #CBD5E1)
 * 5: Dữ liệu số nguyên thường #,##0 (viền, căn phải)
 * 6: Dữ liệu text căn giữa (viền)
 * 7: Dòng HẾT HẠN - text (nền #FEF2F2, chữ #B91C1C đậm)
 * 8: Dòng HẾT HẠN - số #,##0 (nền #FEF2F2, chữ #B91C1C đậm, căn phải)
 * 9: Dòng HẾT HẠN - căn giữa (nền #FEF2F2, chữ #B91C1C đậm)
 * 10: Dòng CẬN HẠN - text (nền #FFFBEB, chữ #B45309 đậm)
 * 11: Dòng CẬN HẠN - số #,##0 (nền #FFFBEB, chữ #B45309 đậm, căn phải)
 * 12: Dòng CẬN HẠN - căn giữa (nền #FFFBEB, chữ #B45309 đậm)
 * 13: Dòng TỔNG CỘNG - text (nền #F1F5F9, đậm)
 * 14: Dòng TỔNG CỘNG - số #,##0 (nền #F1F5F9, đậm, căn phải)
 */

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0"/>
  </numFmts>
  <fonts count="6">
    <font><sz val="11"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="14"/><name val="Calibri"/><color rgb="FF0369A1"/></font>
    <font><i/><sz val="10"/><name val="Calibri"/><color rgb="FF475569"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFB91C1C"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFB45309"/></font>
  </fonts>
  <fills count="6">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0369A1"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF2F2"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFBEB"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="15">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="5" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;
}

function buildWorksheetXml(params: {
  title: string;
  subtitle: string;
  rows: InventoryReportRow[];
}): string {
  const { title, subtitle, rows } = params;
  const colsXml = COLUMN_WIDTHS.map(
    (w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
  ).join("");

  const sheetRows: string[] = [];

  // Dòng 1: Tiêu đề báo cáo
  sheetRows.push(`<row r="1" ht="28" customHeight="1">${textCell("A1", title, 1)}</row>`);
  // Dòng 2: Phụ đề
  sheetRows.push(`<row r="2" ht="20" customHeight="1">${textCell("A2", subtitle, 2)}</row>`);
  // Dòng 3: Khoảng nghỉ
  sheetRows.push(`<row r="3" ht="8" customHeight="1"/>`);

  // Dòng 4: Header 14 cột
  const headerCells = INVENTORY_REPORT_HEADERS.map((label, i) =>
    textCell(`${colLetter(i)}4`, label, 3),
  ).join("");
  sheetRows.push(`<row r="4" ht="30" customHeight="1">${headerCells}</row>`);

  let totalRemaining = 0;
  let totalInitial = 0;
  let totalValue = 0;

  if (rows.length === 0) {
    sheetRows.push(
      `<row r="5" ht="24" customHeight="1">${textCell("A5", "Không có lô thuốc nào thuộc nhóm này tại thời điểm xuất báo cáo.", 6)}</row>`,
    );
  } else {
    rows.forEach((row, idx) => {
      const r = idx + 5;
      totalRemaining += row.quantityRemaining;
      totalInitial += row.quantityInitial;
      totalValue += row.stockValue;

      const textStyle =
        row.rowTone === "EXPIRED" ? 7 : row.rowTone === "NEAR_EXPIRY" ? 10 : 4;
      const numStyle =
        row.rowTone === "EXPIRED" ? 8 : row.rowTone === "NEAR_EXPIRY" ? 11 : 5;
      const centerStyle =
        row.rowTone === "EXPIRED" ? 9 : row.rowTone === "NEAR_EXPIRY" ? 12 : 6;

      const cells = [
        numCell(`A${r}`, idx + 1, centerStyle),
        textCell(`B${r}`, row.drugCode, centerStyle),
        textCell(`C${r}`, row.brandName, textStyle),
        textCell(`D${r}`, row.activeIngredients || "—", textStyle),
        textCell(`E${r}`, row.batchNumber, centerStyle),
        textCell(`F${r}`, row.expiryDateVi, centerStyle),
        numCell(`G${r}`, row.daysLeft, numStyle),
        numCell(`H${r}`, row.quantityRemaining, numStyle),
        numCell(`I${r}`, row.quantityInitial, numStyle),
        textCell(`J${r}`, row.unit, centerStyle),
        numCell(`K${r}`, row.costPrice, numStyle),
        numCell(`L${r}`, row.stockValue, numStyle),
        numCell(`M${r}`, row.sellingPrice, numStyle),
        textCell(`N${r}`, row.fefoStatus, textStyle),
      ].join("");

      sheetRows.push(`<row r="${r}" ht="22" customHeight="1">${cells}</row>`);
    });
  }

  const totalRowNum = (rows.length === 0 ? 5 : rows.length + 4) + 1;
  const totalCells = [
    textCell(`A${totalRowNum}`, "", 13),
    textCell(`B${totalRowNum}`, "TỔNG", 13),
    textCell(`C${totalRowNum}`, `${rows.length} lô thuốc`, 13),
    textCell(`D${totalRowNum}`, "", 13),
    textCell(`E${totalRowNum}`, "", 13),
    textCell(`F${totalRowNum}`, "", 13),
    textCell(`G${totalRowNum}`, "", 13),
    numCell(`H${totalRowNum}`, totalRemaining, 14),
    numCell(`I${totalRowNum}`, totalInitial, 14),
    textCell(`J${totalRowNum}`, "", 13),
    textCell(`K${totalRowNum}`, "", 13),
    numCell(`L${totalRowNum}`, totalValue, 14),
    textCell(`M${totalRowNum}`, "", 13),
    textCell(`N${totalRowNum}`, "", 13),
  ].join("");
  sheetRows.push(`<row r="${totalRowNum}" ht="24" customHeight="1">${totalCells}</row>`);

  const mergeEmpty =
    rows.length === 0 ? `<mergeCell ref="A5:N5"/>` : "";
  const mergeCount = rows.length === 0 ? 3 : 2;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  <cols>${colsXml}</cols>
  <sheetData>${sheetRows.join("")}</sheetData>
  <mergeCells count="${mergeCount}">
    <mergeCell ref="A1:N1"/>
    <mergeCell ref="A2:N2"/>
    ${mergeEmpty}
  </mergeCells>
</worksheet>`;
}

export function buildInventoryWorkbookBytes(params: {
  clinicName: string;
  todayStr: string;
  allRows: InventoryReportRow[];
  alertRows: InventoryReportRow[];
  mode: "FULL" | "ALERTS_ONLY";
}): Uint8Array {
  const { clinicName, todayStr, allRows, alertRows, mode } = params;
  const dateDisplay = todayStr.split("-").reverse().join("/");

  const sheets: Array<{ name: string; xml: string }> =
    mode === "FULL"
      ? [
          {
            name: "1. Tồn kho theo lô",
            xml: buildWorksheetXml({
              title: `BÁO CÁO TỒN KHO THUỐC THEO LÔ FEFO — ${clinicName.toUpperCase()}`,
              subtitle: `Ngày xuất báo cáo: ${dateDisplay} · Tổng số: ${allRows.length} lô · Xuất từ hệ thống AegisRx`,
              rows: allRows,
            }),
          },
          {
            name: "2. Lô cận hạn & Hết hạn",
            xml: buildWorksheetXml({
              title: `DANH SÁCH LÔ CẬN HẠN (<30 NGÀY) & ĐÃ HẾT HẠN — ${clinicName.toUpperCase()}`,
              subtitle: `Ngày xuất báo cáo: ${dateDisplay} · Cần ưu tiên xử lý: ${alertRows.length} lô (đỏ: hết hạn đã khóa · vàng: cận hạn)`,
              rows: alertRows,
            }),
          },
        ]
      : [
          {
            name: "Lô cận hạn & Hết hạn",
            xml: buildWorksheetXml({
              title: `DANH SÁCH LÔ CẬN HẠN (<30 NGÀY) & ĐÃ HẾT HẠN — ${clinicName.toUpperCase()}`,
              subtitle: `Ngày xuất báo cáo: ${dateDisplay} · Tổng số: ${alertRows.length} lô (đỏ: hết hạn đã khóa · vàng: cận hạn)`,
              rows: alertRows,
            }),
          },
        ];

  const contentTypesOverrides = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("");

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${contentTypesOverrides}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookSheetsXml = sheets
    .map(
      (s, i) =>
        `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join("");

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${workbookSheetsXml}</sheets>
</workbook>`;

  const workbookRelsEntries = sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join("");

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${workbookRelsEntries}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zipEntries: ZipEntry[] = [
    { name: "[Content_Types].xml", data: TEXT_ENCODER.encode(contentTypesXml) },
    { name: "_rels/.rels", data: TEXT_ENCODER.encode(rootRelsXml) },
    { name: "xl/workbook.xml", data: TEXT_ENCODER.encode(workbookXml) },
    { name: "xl/_rels/workbook.xml.rels", data: TEXT_ENCODER.encode(workbookRelsXml) },
    { name: "xl/styles.xml", data: TEXT_ENCODER.encode(buildStylesXml()) },
    ...sheets.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: TEXT_ENCODER.encode(s.xml),
    })),
  ];

  return buildStoredZip(zipEntries);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildInventoryCsvContent(rows: InventoryReportRow[]): string {
  const headerLine = INVENTORY_REPORT_HEADERS.map(escapeCsvCell).join(",");
  const dataLines = rows.map((row, idx) =>
    [
      idx + 1,
      row.drugCode,
      row.brandName,
      row.activeIngredients || "—",
      row.batchNumber,
      row.expiryDateVi,
      row.daysLeft,
      row.quantityRemaining,
      row.quantityInitial,
      row.unit,
      row.costPrice,
      row.stockValue,
      row.sellingPrice,
      row.fefoStatus,
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadInventoryXlsx(params: {
  clinicName: string;
  todayStr: string;
  allRows: InventoryReportRow[];
  alertRows: InventoryReportRow[];
  mode: "FULL" | "ALERTS_ONLY";
}): string {
  const compactDate = params.todayStr.replace(/-/g, "");
  const filename =
    params.mode === "FULL"
      ? `Bao-cao-ton-kho-AegisRx-${compactDate}.xlsx`
      : `Lo-can-han-het-han-AegisRx-${compactDate}.xlsx`;

  const bytes = buildInventoryWorkbookBytes(params);
  const blob = new Blob([new Uint8Array(bytes)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerBrowserDownload(blob, filename);
  return filename;
}

export function downloadInventoryCsv(params: {
  todayStr: string;
  rows: InventoryReportRow[];
}): string {
  const compactDate = params.todayStr.replace(/-/g, "");
  const filename = `Bao-cao-ton-kho-AegisRx-${compactDate}.csv`;
  const csv = buildInventoryCsvContent(params.rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  triggerBrowserDownload(blob, filename);
  return filename;
}
