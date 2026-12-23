import { NextResponse } from "next/server";
import { z } from "zod";

import { matchMedicineTextToCatalog } from "@/lib/clinical/medicine-matcher";
import {
  fetchClinicCatalogDrugs,
  getClinicSessionContext,
} from "@/lib/db-server";
import {
  ISO_DATE_REGEX,
  sanitizeBatchNumber,
} from "@/lib/inventory-helpers";
import type { ActiveIngredient } from "@/lib/types";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const AI_REQUEST_TIMEOUT_MS = 11_000;
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

const FALLBACK_MESSAGE =
  "Chưa đọc rõ dữ liệu từ ảnh hóa đơn. Dược sĩ vui lòng thêm dòng thủ công hoặc bấm \"Dùng hóa đơn mẫu thử nhanh\".";

const looseNumberOrNull = z.preprocess((v) => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "string") {
    const cleaned = v.replace(/[^\d.,-]/g, "").replace(",", ".");
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}, z.number().finite().min(0).max(1_000_000_000).nullable());

const invoiceScanOutputSchema = z.object({
  items: z
    .array(
      z.object({
        detected_name: z.string().trim().min(1).max(180),
        active_text: z.string().trim().max(200).optional().default(""),
        batch_number: z.string().trim().max(80).optional().default(""),
        expiry_date: z.string().trim().max(40).optional().default(""),
        quantity: looseNumberOrNull.optional().default(null),
        cost_price: looseNumberOrNull.optional().default(null),
        is_pack: z.boolean().optional().default(false),
        pack_count: looseNumberOrNull.optional().default(null),
        units_per_pack: looseNumberOrNull.optional().default(null),
        cost_per_pack: looseNumberOrNull.optional().default(null),
      }),
    )
    .max(15),
});

export interface ScannedInvoiceItem {
  detected_name: string;
  active_text: string;
  matched_drug_id: string | null;
  matched_drug_name: string | null;
  batch_number: string;
  expiry_date: string;
  quantity: number | null;
  cost_price: number | null;
  is_pack: boolean;
  pack_count: number | null;
  units_per_pack: number | null;
  cost_per_pack: number | null;
}

function normalizeExpiryDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  if (
    ISO_DATE_REGEX.test(trimmed) &&
    !Number.isNaN(Date.parse(`${trimmed}T00:00:00Z`))
  ) {
    return trimmed;
  }

  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yyyy = dmy[3];
    const candidate = `${yyyy}-${mm}-${dd}`;
    if (!Number.isNaN(Date.parse(`${candidate}T00:00:00Z`))) {
      return candidate;
    }
  }

  const my = trimmed.match(/^(\d{1,2})[/-](\d{4})$/);
  if (my) {
    const mmNum = Number(my[1]);
    const yyyyNum = Number(my[2]);
    if (mmNum >= 1 && mmNum <= 12 && yyyyNum >= 2000 && yyyyNum <= 2100) {
      const lastDay = new Date(Date.UTC(yyyyNum, mmNum, 0)).getUTCDate();
      return `${yyyyNum}-${String(mmNum).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    }
  }

  return "";
}

function extractJsonText(rawText: string): string {
  return rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
}

export async function POST(request: Request) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { ok: false, readable: false, error: "Vui lòng đăng nhập lại.", items: [] },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json(
      { ok: false, readable: false, error: ctx.dbError, items: [] },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json(
        {
          ok: false,
          readable: false,
          message: "Vui lòng chọn ảnh hóa đơn hoặc vỏ hộp thuốc để quét.",
          items: [],
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          readable: false,
          message: "Ảnh quá lớn (tối đa 5MB). Vui lòng chọn ảnh nhẹ hơn.",
          items: [],
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const mimeType = file.type || "image/jpeg";
    if (!mimeType.startsWith("image/")) {
      return NextResponse.json(
        {
          ok: false,
          readable: false,
          message: "Tệp không hợp lệ. Vui lòng chọn tệp ảnh (JPG/PNG/WebP).",
          items: [],
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          ok: false,
          readable: false,
          message:
            "Chưa cấu hình khóa AI đọc hóa đơn trên máy chủ. Vui lòng thêm dòng thủ công hoặc bấm \"Dùng hóa đơn mẫu thử nhanh\".",
          items: [],
        },
        { status: 200, headers: NO_STORE_HEADERS },
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    const dataUrl = `data:${mimeType};base64,${base64}`;

    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const baseUrl = process.env.GEMINI_BASE_URL?.trim().replace(/\/+$/, "");

    const prompt = [
      "Bạn chỉ làm nhiệm vụ trích xuất thông tin nhập kho từ ảnh hóa đơn mua thuốc hoặc vỏ hộp thuốc.",
      "KHÔNG tự bịa dữ liệu không có trên ảnh. Trường nào không đọc được thì để chuỗi rỗng \"\" hoặc null.",
      "Quy đổi hạn sử dụng (DD/MM/YYYY hoặc MM/YYYY) sang định dạng YYYY-MM-DD (nếu chỉ có tháng/năm thì lấy ngày cuối tháng).",
      "Nếu hóa đơn ghi theo hộp/vỉ có quy cách (vd: 5 hộp x 30 viên, giá 45.000đ/hộp), đặt is_pack = true và điền pack_count, units_per_pack, cost_per_pack.",
      "Nếu ghi đơn vị lẻ (viên/ống/chai), đặt is_pack = false và điền quantity, cost_price.",
      'Chỉ trả về JSON thuần đúng cấu trúc: {"items":[{"detected_name":string,"active_text":string,"batch_number":string,"expiry_date":string,"quantity":number|null,"cost_price":number|null,"is_pack":boolean,"pack_count":number|null,"units_per_pack":number|null,"cost_per_pack":number|null}]}.',
      'Nếu không thấy dòng thuốc nào rõ ràng, trả về {"items":[]}.',
    ].join("\n");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);

    let rawText: string | undefined;
    try {
      if (baseUrl) {
        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: prompt },
                  { type: "image_url", image_url: { url: dataUrl } },
                ],
              },
            ],
            temperature: 0.1,
            response_format: { type: "json_object" },
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            choices?: Array<{ message?: { content?: string | null } }>;
          };
          rawText = json.choices?.[0]?.message?.content ?? undefined;
        }
      } else {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType, data: base64 } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json",
            },
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
        }
      }
    } finally {
      clearTimeout(timeout);
    }

    if (!rawText) {
      return NextResponse.json(
        {
          ok: false,
          readable: false,
          message: FALLBACK_MESSAGE,
          items: [],
        },
        { status: 200, headers: NO_STORE_HEADERS },
      );
    }

    const parsedJson = JSON.parse(extractJsonText(rawText));
    const validated = invoiceScanOutputSchema.safeParse(parsedJson);
    if (!validated.success || validated.data.items.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          readable: false,
          message: FALLBACK_MESSAGE,
          items: [],
        },
        { status: 200, headers: NO_STORE_HEADERS },
      );
    }

    const [drugs, ingRes] = await Promise.all([
      fetchClinicCatalogDrugs(ctx.db, ctx.clinic.id),
      ctx.db
        .from("active_ingredients")
        .select("id, code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note"),
    ]);
    const ingredients = (ingRes.data ?? []) as ActiveIngredient[];

    let unmatchedCount = 0;
    const items: ScannedInvoiceItem[] = validated.data.items.map((item) => {
      const match = matchMedicineTextToCatalog(
        item.detected_name,
        item.active_text,
        drugs,
        ingredients,
      );
      if (!match.matched_drug_id) {
        unmatchedCount += 1;
      }

      return {
        detected_name: item.detected_name,
        active_text: item.active_text,
        matched_drug_id: match.matched_drug_id,
        matched_drug_name: match.matched_drug_name,
        batch_number: item.batch_number
          ? sanitizeBatchNumber(item.batch_number)
          : "",
        expiry_date: normalizeExpiryDate(item.expiry_date),
        quantity: item.quantity !== null ? Math.round(item.quantity) : null,
        cost_price: item.cost_price !== null ? Math.round(item.cost_price) : null,
        is_pack: item.is_pack,
        pack_count:
          item.pack_count !== null ? Math.round(item.pack_count) : null,
        units_per_pack:
          item.units_per_pack !== null ? Math.round(item.units_per_pack) : null,
        cost_per_pack:
          item.cost_per_pack !== null ? Math.round(item.cost_per_pack) : null,
      };
    });

    const summaryMsg =
      unmatchedCount > 0
        ? `Đã đọc ${items.length} dòng từ ảnh (${unmatchedCount} dòng chưa khớp tự động — dược sĩ vui lòng chọn lại thuốc đúng trước khi lưu).`
        : `Đã đọc và đối khớp ${items.length} dòng từ ảnh. Dược sĩ vui lòng rà soát số lượng, hạn dùng và giá nhập trước khi xác nhận.`;

    return NextResponse.json(
      {
        ok: true,
        readable: true,
        message: summaryMsg,
        items,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json(
        {
          ok: false,
          readable: false,
          message:
            "Trợ lý AI đọc hóa đơn phản hồi quá thời gian (11 giây). Dược sĩ vui lòng nhập tay hoặc bấm \"Dùng hóa đơn mẫu thử nhanh\".",
          items: [],
        },
        { status: 200, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        ok: false,
        readable: false,
        message: FALLBACK_MESSAGE,
        items: [],
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }
}
