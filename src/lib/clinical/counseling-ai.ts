import "server-only";

import { z } from "zod";

import type { SafetyReport, ScheduleSlot } from "@/lib/clinical/safety-engine";

const AI_REQUEST_TIMEOUT_MS = 11_000;

const geminiCounselingSchema = z.object({
  summary: z.string().trim().min(10).max(500),
  key_reminders: z.array(z.string().trim().min(4).max(220)).min(2).max(5),
  warning_signs: z.array(z.string().trim().min(4).max(220)).min(1).max(4),
});

export interface CounselingOutput {
  formatted_text: string;
  source: "gemini" | "deterministic_fallback";
}

function buildDeterministicCounseling(
  patientName: string,
  diagnosisNote: string,
  safetyReport: SafetyReport,
  schedulePlan: ScheduleSlot[],
): CounselingOutput {
  const lines: string[] = [];
  lines.push(
    `Hướng dẫn sử dụng thuốc cho bệnh nhân ${patientName}${diagnosisNote ? ` (${diagnosisNote})` : ""}:`,
  );

  if (schedulePlan.length > 0) {
    lines.push("• Tuân thủ đúng khung giờ uống thuốc đã chia sẵn (đặc biệt lưu ý uống trước hay sau bữa ăn).");
  }

  const separationAlerts = safetyReport.alerts.filter(
    (a) => (a.min_separation_hours ?? 0) > 0,
  );
  for (const alert of separationAlerts) {
    lines.push(`• ${alert.clinical_advice}`);
  }

  const dupOrHigh = safetyReport.ingredient_doses.filter(
    (d) => d.percent_of_max >= 70 || d.is_duplicate,
  );
  if (dupOrHigh.length > 0) {
    lines.push(
      `• Không tự ý mua thêm thuốc ngoài đơn chứa hoạt chất ${dupOrHigh
        .map((d) => d.ingredient_name)
        .join(", ")} để tránh cộng dồn quá liều.`,
    );
  }

  lines.push(
    "• Ngừng thuốc và liên hệ ngay bác sĩ/nhà thuốc nếu xuất hiện nổi mẩn, khó thở, đau dạ dày dữ dội hoặc bất thường sau khi uống.",
  );

  return {
    formatted_text: lines.join("\n"),
    source: "deterministic_fallback",
  };
}

/**
 * Trợ lý UX Gemini API: chỉ biên tập lời dặn dò dễ hiểu cho bệnh nhân từ kết quả
 * Safety Engine đã khóa. Bắt buộc validate bằng Zod 4 + có Fallback xác định 100%.
 */
export async function generatePatientCounselingNote(params: {
  patientName: string;
  diagnosisNote: string;
  safetyReport: SafetyReport;
  schedulePlan: ScheduleSlot[];
  drugSummaries: Array<{
    brand_name: string;
    dose_units_per_take: number;
    unit: string;
    doses_per_day: number;
    days_supply: number;
  }>;
}): Promise<CounselingOutput> {
  const fallback = buildDeterministicCounseling(
    params.patientName,
    params.diagnosisNote,
    params.safetyReport,
    params.schedulePlan,
  );

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return fallback;
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const baseUrl = process.env.GEMINI_BASE_URL?.trim().replace(/\/+$/, "");

  const prompt = [
    "Bạn là dược sĩ lâm sàng viết lời dặn dò ngắn gọn, thân thiện bằng tiếng Việt cho bệnh nhân.",
    "QUY TẮC TUYỆT ĐỐI: KHÔNG thay đổi liều lượng, KHÔNG tự thêm thuốc, KHÔNG phủ nhận cảnh báo tương tác đã kiểm duyệt.",
    'Chỉ trả về JSON thuần đúng cấu trúc: {"summary": string, "key_reminders": string[], "warning_signs": string[]}.',
    "",
    `Bệnh nhân: ${params.patientName}`,
    `Chẩn đoán: ${params.diagnosisNote || "Theo chỉ định bác sĩ"}`,
    `Danh sách thuốc: ${JSON.stringify(params.drugSummaries)}`,
    `Lịch uống đã chia: ${JSON.stringify(
      params.schedulePlan.map((s) => ({
        time: s.time,
        drugs: s.drugs.map((d) => ({
          name: d.brand_name,
          meal: d.meal_instruction,
          sep: d.separation_note,
        })),
      })),
    )}`,
    `Cảnh báo lâm sàng: ${JSON.stringify(
      params.safetyReport.alerts.map((a) => ({
        severity: a.severity,
        title: a.title,
        advice: a.clinical_advice,
      })),
    )}`,
  ].join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);

  try {
    let rawText: string | undefined;

    if (baseUrl) {
      // Hỗ trợ proxy chuẩn OpenAI-compatible (vd: https://ai.starimg.ru/v1)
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
          temperature: 0.2,
          response_format: { type: "json_object" },
        }),
      });

      if (!response.ok) {
        return fallback;
      }

      const payload = (await response.json()) as {
        choices?: Array<{
          message?: { content?: string | null };
        }>;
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
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!response.ok) {
        return fallback;
      }

      const payload = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    }

    if (!rawText) {
      return fallback;
    }

    const cleanedJsonText = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "");

    const parsedJson = JSON.parse(cleanedJsonText);
    const validated = geminiCounselingSchema.safeParse(parsedJson);
    if (!validated.success) {
      return fallback;
    }

    const { summary, key_reminders, warning_signs } = validated.data;
    const formatted = [
      summary,
      ...key_reminders.map((r) => `• ${r}`),
      "Dấu hiệu cần liên hệ bác sĩ ngay:",
      ...warning_signs.map((w) => `– ${w}`),
    ].join("\n");

    return {
      formatted_text: formatted,
      source: "gemini",
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}