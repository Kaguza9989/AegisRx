import { NextResponse } from "next/server";
import { z } from "zod";

import { matchMedicineTextToCatalog } from "@/lib/clinical/medicine-matcher";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActiveIngredient, Drug } from "@/lib/types";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const AI_REQUEST_TIMEOUT_MS = 11_000;
const FRIENDLY_FALLBACK =
  "Chưa đọc rõ chữ trên ảnh, bạn có thể gõ nhanh tên thuốc bên dưới.";

const visionOutputSchema = z.object({
  medicines: z
    .array(
      z.object({
        detected_name: z.string().trim().min(1).max(160),
        active_text: z.string().trim().max(200).optional().default(""),
        strength_text: z.string().trim().max(80).optional().default(""),
      }),
    )
    .max(12),
});

export interface ScannedMedicineCandidate {
  id: string;
  detected_name: string;
  active_text: string;
  strength_text: string;
  matched_drug_id: string | null;
  matched_drug_name: string | null;
  doses_per_day: number;
  dose_units_per_take: number;
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json(
        {
          readable: false,
          message: FRIENDLY_FALLBACK,
          medicines: [],
        },
        { status: 200 },
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        {
          readable: false,
          message: "Ảnh quá lớn (tối đa 5MB). Vui lòng chọn ảnh nhẹ hơn.",
          medicines: [],
        },
        { status: 400 },
      );
    }

    const mimeType = file.type || "image/jpeg";
    if (!mimeType.startsWith("image/")) {
      return NextResponse.json(
        {
          readable: false,
          message: "Vui lòng chọn tệp hình ảnh hợp lệ (chụp từ điện thoại hoặc tải lên).",
          medicines: [],
        },
        { status: 400 },
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({
        readable: false,
        message: FRIENDLY_FALLBACK,
        medicines: [],
      });
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    const dataUrl = `data:${mimeType};base64,${base64}`;

    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const baseUrl = process.env.GEMINI_BASE_URL?.trim().replace(/\/+$/, "");

    // CHỈ yêu cầu đọc chữ trên ảnh vỏ thuốc, TUYỆT ĐỐI KHÔNG tự kết luận an toàn/nguy hiểm
    const prompt = [
      "Bạn chỉ làm đúng MỘT nhiệm vụ: đọc chữ trên ảnh vỏ hộp, vỉ thuốc hoặc đơn thuốc giấy.",
      "KHÔNG ĐƯỢC tự đánh giá an toàn hay nguy hiểm, KHÔNG tư vấn liều.",
      'Chỉ trả về JSON thuần đúng cấu trúc: {"medicines":[{"detected_name":string,"active_text":string,"strength_text":string}]}.',
      "Nếu ảnh mờ không thấy chữ thuốc nào, trả về {\"medicines\":[]}.",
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
      return NextResponse.json({
        readable: false,
        message: FRIENDLY_FALLBACK,
        medicines: [],
      });
    }

    const cleaned = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "");
    const validated = visionOutputSchema.safeParse(JSON.parse(cleaned));

    if (!validated.success || validated.data.medicines.length === 0) {
      return NextResponse.json({
        readable: false,
        message: FRIENDLY_FALLBACK,
        medicines: [],
      });
    }

    const admin = createAdminClient();
    const [drugsRes, ingRes] = await Promise.all([
      admin
        .from("drugs")
        .select(
          "id, clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global, created_at",
        )
        .eq("is_global", true),
      admin
        .from("active_ingredients")
        .select(
          "id, code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note",
        ),
    ]);

    const drugs = (drugsRes.data ?? []) as Drug[];
    const ingredients = (ingRes.data ?? []) as ActiveIngredient[];

    const medicines: ScannedMedicineCandidate[] =
      validated.data.medicines.map((item, idx) => {
        const match = matchMedicineTextToCatalog(
          item.detected_name,
          item.active_text,
          drugs,
          ingredients,
        );
        return {
          id: `scan-${Date.now()}-${idx}`,
          detected_name: item.detected_name,
          active_text: item.active_text,
          strength_text: item.strength_text,
          matched_drug_id: match.matched_drug_id,
          matched_drug_name: match.matched_drug_name,
          doses_per_day: 2,
          dose_units_per_take: 1,
        };
      });

    return NextResponse.json({
      readable: true,
      message: `Đã đọc được ${medicines.length} tên thuốc từ ảnh. Vui lòng kiểm tra lại trước khi đối chiếu.`,
      medicines,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json({
        readable: false,
        message:
          "Hệ thống đọc ảnh phản hồi quá thời gian (11 giây). Bạn vui lòng gõ tên thuốc hoặc chọn mẫu thử bên dưới.",
        medicines: [],
      });
    }
    return NextResponse.json({
      readable: false,
      message: FRIENDLY_FALLBACK,
      medicines: [],
    });
  }
}
