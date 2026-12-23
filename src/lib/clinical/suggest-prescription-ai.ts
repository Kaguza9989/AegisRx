import "server-only";

import { z } from "zod";

const AI_REQUEST_TIMEOUT_MS = 11_000;

const FALLBACK_MESSAGE =
  "Chưa kết nối được trợ lý gợi ý lúc này, bác sĩ vui lòng chọn thuốc thủ công bên dưới.";

const EMPTY_RESULT_MESSAGE =
  "Trợ lý chưa tìm thấy thuốc phù hợp trong danh mục còn hạn hiện tại. Bác sĩ vui lòng chọn thuốc thủ công bên dưới.";

const loosePositiveOrZeroNumber = z.preprocess(
  (v) => (typeof v === "string" ? Number(v.replace(",", ".")) : v),
  z.number().finite().min(0).max(20),
);

const loosePositiveInt = z.preprocess(
  (v) => (typeof v === "string" ? Number(v) : v),
  z.number().finite().min(1).max(1000),
);

const geminiDraftItemSchema = z.object({
  drugId: z.string().trim().min(1),
  sang: loosePositiveOrZeroNumber.default(0),
  trua: loosePositiveOrZeroNumber.default(0),
  toi: loosePositiveOrZeroNumber.default(0),
  soNgay: loosePositiveInt.default(5),
  soLuong: loosePositiveInt.default(5),
  cachDung: z.string().trim().max(350).optional().default("Uống theo chỉ định"),
  lyDo: z.string().trim().max(600).optional().default("Phù hợp chẩn đoán hiện tại"),
});

const geminiDraftSchema = z.object({
  tomTatChoBacSi: z
    .string()
    .trim()
    .min(5)
    .max(2000)
    .optional()
    .default("Đơn nháp tham khảo theo chẩn đoán và thuốc còn hạn trong kho."),
  items: z.array(geminiDraftItemSchema).min(1).max(6),
});

export interface ValidInventoryDrugContext {
  drugId: string;
  brandName: string;
  unit: string;
  mealTiming: "BEFORE_MEAL" | "AFTER_MEAL" | "ANYTIME";
  defaultDosesPerDay: number;
  availableStock: number;
  ingredients: Array<{
    code: string;
    name: string;
    amount_mg: number;
  }>;
}

export interface SuggestPatientContext {
  age: number | null;
  birthYear: number | null;
  weightKg: number | null;
  allergies: string[];
  isPregnant: boolean;
  isBreastfeeding: boolean;
  hasLiverDisease: boolean;
  hasKidneyDisease: boolean;
  chronicConditions: string[];
  cleanNotes: string;
}

export interface SuggestedPrescriptionItem {
  drugId: string;
  brandName: string;
  unit: string;
  sang: number;
  trua: number;
  toi: number;
  soNgay: number;
  soLuong: number;
  dose_units_per_take: number;
  doses_per_day: number;
  days_supply: number;
  cachDung: string;
  lyDo: string;
}

export interface SuggestPrescriptionResult {
  ok: boolean;
  fallback: boolean;
  message?: string;
  tomTatChoBacSi: string;
  items: SuggestedPrescriptionItem[];
}

function defaultMealInstruction(
  timing: ValidInventoryDrugContext["mealTiming"],
): string {
  if (timing === "BEFORE_MEAL") return "Uống trước ăn 30 phút";
  if (timing === "AFTER_MEAL") return "Uống sau ăn no";
  return "Uống trong hoặc ngoài bữa ăn";
}

function extractJsonText(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function roundHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

/**
 * Chuẩn hóa & hậu kiểm nghiêm ngặt đơn nháp AI:
 * - Chỉ giữ drugId có thật trong kho còn hạn & tồn kho > 0.
 * - Không trùng drugId trong cùng đơn.
 * - Tổng số lượng luôn >= 1 và <= tồn kho thực tế, đồng bộ khớp với công thức
 *   `dose_units_per_take * doses_per_day * days_supply` của Trạm Kê đơn.
 */
function sanitizeDraftItems(
  rawItems: z.infer<typeof geminiDraftItemSchema>[],
  drugMap: Map<string, ValidInventoryDrugContext>,
): SuggestedPrescriptionItem[] {
  const seen = new Set<string>();
  const sanitized: SuggestedPrescriptionItem[] = [];

  for (const raw of rawItems) {
    if (seen.has(raw.drugId)) continue;
    const drug = drugMap.get(raw.drugId);
    if (!drug || drug.availableStock < 1) continue;

    let sang = roundHalf(Math.max(0, Math.min(4, raw.sang)));
    let trua = roundHalf(Math.max(0, Math.min(4, raw.trua)));
    let toi = roundHalf(Math.max(0, Math.min(4, raw.toi)));

    // Nếu AI trả cả 3 buổi = 0, điền lịch mặc định hợp lý của thuốc
    if (sang === 0 && trua === 0 && toi === 0) {
      const def = Math.max(1, Math.min(3, drug.defaultDosesPerDay || 2));
      sang = 1;
      toi = def >= 2 ? 1 : 0;
      trua = def >= 3 ? 1 : 0;
    }

    // Nếu tồn kho quá ít (< tổng liều 1 ngày), hạ số buổi để không âm/thiếu kho
    let activeSessions = [
      { key: "sang" as const, val: sang },
      { key: "trua" as const, val: trua },
      { key: "toi" as const, val: toi },
    ].filter((s) => s.val > 0);

    let dailyTotal = sang + trua + toi;
    if (Math.ceil(dailyTotal) > drug.availableStock) {
      if (drug.availableStock === 1) {
        sang = 1;
        trua = 0;
        toi = 0;
      } else {
        sang = 1;
        trua = 0;
        toi = Math.min(1, drug.availableStock - 1);
      }
      activeSessions = [
        { key: "sang" as const, val: sang },
        { key: "trua" as const, val: trua },
        { key: "toi" as const, val: toi },
      ].filter((s) => s.val > 0);
      dailyTotal = sang + trua + toi;
    }

    const dosesPerDay = Math.max(1, Math.min(4, activeSessions.length));
    const perTake = Math.max(
      0.5,
      roundHalf(dailyTotal / dosesPerDay),
    );
    const actualDaily = perTake * dosesPerDay;

    const requestedDays = Math.max(1, Math.min(30, Math.round(raw.soNgay || 5)));
    const maxAffordableDays = Math.max(
      1,
      Math.floor(drug.availableStock / Math.max(0.5, actualDaily)),
    );
    const daysSupply = Math.min(requestedDays, maxAffordableDays);
    const computedQty = Math.min(
      drug.availableStock,
      Math.max(1, Math.ceil(perTake * dosesPerDay * daysSupply)),
    );

    seen.add(drug.drugId);
    sanitized.push({
      drugId: drug.drugId,
      brandName: drug.brandName,
      unit: drug.unit,
      sang,
      trua,
      toi,
      soNgay: daysSupply,
      soLuong: computedQty,
      dose_units_per_take: perTake,
      doses_per_day: dosesPerDay,
      days_supply: daysSupply,
      cachDung: raw.cachDung || defaultMealInstruction(drug.mealTiming),
      lyDo: raw.lyDo || "Phù hợp với chẩn đoán và tình trạng người bệnh.",
    });
  }

  return sanitized;
}

export async function suggestPrescriptionDraft(params: {
  patient: SuggestPatientContext;
  diagnosisNote: string;
  symptomNote?: string;
  availableDrugs: ValidInventoryDrugContext[];
}): Promise<SuggestPrescriptionResult> {
  if (params.availableDrugs.length === 0) {
    return {
      ok: false,
      fallback: true,
      message: EMPTY_RESULT_MESSAGE,
      tomTatChoBacSi: "",
      items: [],
    };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      fallback: true,
      message: FALLBACK_MESSAGE,
      tomTatChoBacSi: "",
      items: [],
    };
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const baseUrl = process.env.GEMINI_BASE_URL?.trim().replace(/\/+$/, "");

  const drugMap = new Map(params.availableDrugs.map((d) => [d.drugId, d]));

  const specialFlags: string[] = [];
  if (params.patient.isPregnant) specialFlags.push("Đang mang thai");
  if (params.patient.isBreastfeeding) specialFlags.push("Đang cho con bú");
  if (params.patient.hasLiverDisease) specialFlags.push("Có bệnh lý về gan");
  if (params.patient.hasKidneyDisease) specialFlags.push("Có bệnh lý về thận");
  if (params.patient.chronicConditions.length > 0) {
    specialFlags.push(
      `Bệnh mãn tính: ${params.patient.chronicConditions.join(", ")}`,
    );
  }

  const prompt = [
    "Bạn là trợ lý dược lâm sàng hỗ trợ bác sĩ soạn ĐƠN NHÁP THAM KHẢO bằng tiếng Việt.",
    "Đơn nháp chỉ mang tính tham khảo để bác sĩ kiểm tra và chỉnh sửa, hệ thống an toàn sẽ đối chiếu độc lập sau.",
    "",
    "QUY TẮC BẮT BUỘC:",
    "1. CHỈ ĐƯỢC chọn thuốc có `drugId` nằm CHÍNH XÁC trong danh sách `thuoc_con_han_trong_kho` bên dưới. Tuyệt đối không tự bịa `drugId` hoặc tên thuốc ngoài danh mục.",
    "2. TUYỆT ĐỐI TRÁNH hoạt chất mà bệnh nhân bị dị ứng (hoặc cùng nhóm hoạt chất gây dị ứng chéo như Amoxicillin/Penicillin).",
    "3. TRÁNH thuốc chống chỉ định với tình trạng đặc biệt: ví dụ mẹ bầu/cho con bú tránh Ibuprofen/Aspirin/Ciprofloxacin/Warfarin; bệnh gan thận tránh lạm dụng Paracetamol liều cao hoặc thuốc kháng viêm NSAID nặng thận; trẻ em < 15 tuổi hoặc < 40kg phải hạ liều hợp lý theo cân nặng.",
    "4. Không kê hai thuốc trùng cùng một hoạt chất gây quá liều và tránh phối hợp các cặp thuốc kỵ nhau.",
    "5. Chọn 1 đến 4 thuốc phù hợp nhất với chẩn đoán; đảm bảo `soLuong <= availableStock`.",
    "6. Viết tiếng Việt đời thường, rõ ràng, dễ hiểu.",
    "",
    "CẤU TRÚC JSON TRẢ VỀ DUY NHẤT (không markdown, không giải thích ngoài JSON):",
    '{"tomTatChoBacSi":"1-2 câu nêu rõ đơn nháp đã cân nhắc yếu tố nào của bệnh nhân","items":[{"drugId":"uuid","sang":number,"trua":number,"toi":number,"soNgay":number,"soLuong":number,"cachDung":"Uống sau ăn no","lyDo":"1 câu ngắn giải thích vì sao chọn"}]}',
    "",
    `HỒ SƠ BỆNH NHÂN: ${JSON.stringify({
      tuoi: params.patient.age,
      nam_sinh: params.patient.birthYear,
      can_nang_kg: params.patient.weightKg,
      di_ung_hoat_chat: params.patient.allergies,
      tinh_trang_dac_biet: specialFlags,
      ghi_chu: params.patient.cleanNotes || null,
    })}`,
    `CHẨN ĐOÁN: ${params.diagnosisNote}`,
    params.symptomNote
      ? `TRIỆU CHỨNG / GHI CHÚ THÊM: ${params.symptomNote}`
      : "",
    `thuoc_con_han_trong_kho: ${JSON.stringify(
      params.availableDrugs.map((d) => ({
        drugId: d.drugId,
        ten_thuoc: d.brandName,
        don_vi: d.unit,
        thoi_diem_an: d.mealTiming,
        ton_con_han: d.availableStock,
        hoat_chat: d.ingredients.map((i) => `${i.name} (${i.code}) ${i.amount_mg}mg`),
      })),
    )}`,
  ]
    .filter(Boolean)
    .join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);

  try {
    let rawText: string | undefined;

    if (baseUrl) {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.15,
          response_format: { type: "json_object" },
        }),
      });

      if (!response.ok) {
        return {
          ok: false,
          fallback: true,
          message: FALLBACK_MESSAGE,
          tomTatChoBacSi: "",
          items: [],
        };
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      rawText = payload.choices?.[0]?.message?.content ?? undefined;
    } else {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.15,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!response.ok) {
        return {
          ok: false,
          fallback: true,
          message: FALLBACK_MESSAGE,
          tomTatChoBacSi: "",
          items: [],
        };
      }

      const payload = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    }

    if (!rawText) {
      return {
        ok: false,
        fallback: true,
        message: FALLBACK_MESSAGE,
        tomTatChoBacSi: "",
        items: [],
      };
    }

    const parsedJson = JSON.parse(extractJsonText(rawText));
    const validated = geminiDraftSchema.safeParse(parsedJson);
    if (!validated.success) {
      return {
        ok: false,
        fallback: true,
        message: FALLBACK_MESSAGE,
        tomTatChoBacSi: "",
        items: [],
      };
    }

    const validItems = sanitizeDraftItems(validated.data.items, drugMap);
    if (validItems.length === 0) {
      return {
        ok: false,
        fallback: true,
        message: EMPTY_RESULT_MESSAGE,
        tomTatChoBacSi: "",
        items: [],
      };
    }

    return {
      ok: true,
      fallback: false,
      tomTatChoBacSi: validated.data.tomTatChoBacSi,
      items: validItems,
    };
  } catch {
    return {
      ok: false,
      fallback: true,
      message: FALLBACK_MESSAGE,
      tomTatChoBacSi: "",
      items: [],
    };
  } finally {
    clearTimeout(timeout);
  }
}
