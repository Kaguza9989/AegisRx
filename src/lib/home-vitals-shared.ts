/**
 * Chỉ số sức khỏe đo tại nhà (huyết áp, đường huyết).
 * File dùng chung cho cả máy chủ và trình duyệt: chỉ chứa hàm thuần, không phụ thuộc môi trường.
 * Việc xếp mức Bình thường / Cần lưu ý / Nguy hiểm là quy tắc cố định, KHÔNG dùng trí tuệ nhân tạo.
 */

export type VitalKind = "BLOOD_PRESSURE" | "BLOOD_SUGAR";
export type VitalLevel = "NORMAL" | "WARNING" | "CRITICAL";

export interface HomeVital {
  id: string;
  kind: VitalKind;
  systolic: number | null;
  diastolic: number | null;
  glucose_mmol: number | null;
  level: VitalLevel;
  message: string;
  note: string;
  /** Thời điểm đo (ISO 8601). */
  measured_at: string;
  /** `local` = mới lưu tạm trên thiết bị này, chưa gửi lên phòng khám. */
  source?: "server" | "local";
}

export interface VitalAssessment {
  level: VitalLevel;
  message: string;
}

export const VITAL_LEVEL_LABEL_VI: Record<VitalLevel, string> = {
  NORMAL: "Bình thường",
  WARNING: "Cần lưu ý",
  CRITICAL: "Nguy hiểm",
};

export const VITAL_LEVEL_BADGE_CLASS: Record<VitalLevel, string> = {
  NORMAL: "badge-safe",
  WARNING: "badge-warning",
  CRITICAL: "badge-critical",
};

export function classifyBloodPressure(
  systolic: number,
  diastolic: number,
): VitalAssessment {
  if (systolic >= 180 || diastolic >= 110) {
    return {
      level: "CRITICAL",
      message:
        "Huyết áp rất cao. Hãy ngồi nghỉ, đo lại sau 5 phút. Nếu vẫn cao hoặc có đau đầu, chóng mặt, khó thở, hãy gọi 115 hoặc đến cơ sở y tế ngay.",
    };
  }
  if (systolic < 80 || diastolic < 50) {
    return {
      level: "CRITICAL",
      message:
        "Huyết áp quá thấp. Hãy nằm nghỉ, kê cao chân và liên hệ bác sĩ ngay.",
    };
  }
  if (systolic >= 140 || diastolic >= 90) {
    return {
      level: "WARNING",
      message:
        "Huyết áp cao hơn mức an toàn. Nên nghỉ ngơi 15 phút, đo lại và báo cho bác sĩ nếu vẫn còn cao.",
    };
  }
  if (systolic < 90 || diastolic < 60) {
    return {
      level: "WARNING",
      message:
        "Huyết áp hơi thấp. Hãy ngồi nghỉ, uống nước và theo dõi thêm.",
    };
  }
  return {
    level: "NORMAL",
    message: "Huyết áp trong mức an toàn. Bạn đang kiểm soát tốt!",
  };
}

export function classifyGlucose(glucoseMmol: number): VitalAssessment {
  if (glucoseMmol >= 13.9) {
    return {
      level: "CRITICAL",
      message:
        "Đường huyết rất cao. Hãy uống nước, không tự ý tăng liều thuốc và liên hệ bác sĩ ngay trong hôm nay.",
    };
  }
  if (glucoseMmol < 3) {
    return {
      level: "CRITICAL",
      message:
        "Đường huyết quá thấp. Hãy ăn hoặc uống ngay thứ có đường (nước ngọt, kẹo), rồi báo người thân và bác sĩ.",
    };
  }
  if (glucoseMmol > 10) {
    return {
      level: "WARNING",
      message:
        "Đường huyết cao hơn mức an toàn. Hạn chế đồ ngọt, uống đủ nước và báo bác sĩ trước ngày tái khám.",
    };
  }
  if (glucoseMmol < 3.9) {
    return {
      level: "WARNING",
      message: "Đường huyết hơi thấp. Nên ăn nhẹ và đo lại sau 15 phút.",
    };
  }
  return {
    level: "NORMAL",
    message: "Đường huyết trong mức an toàn. Rất tốt!",
  };
}

export function assessVital(input: {
  kind: VitalKind;
  systolic?: number | null;
  diastolic?: number | null;
  glucose_mmol?: number | null;
}): VitalAssessment {
  if (input.kind === "BLOOD_PRESSURE") {
    return classifyBloodPressure(
      Number(input.systolic ?? 0),
      Number(input.diastolic ?? 0),
    );
  }
  return classifyGlucose(Number(input.glucose_mmol ?? 0));
}

export function formatVitalValue(v: Pick<HomeVital, "kind" | "systolic" | "diastolic" | "glucose_mmol">): string {
  if (v.kind === "BLOOD_PRESSURE") {
    return `${v.systolic ?? "—"}/${v.diastolic ?? "—"} mmHg`;
  }
  const g = Number(v.glucose_mmol ?? 0);
  return `${g.toFixed(1).replace(".", ",")} mmol/L`;
}

export function vitalKindLabel(kind: VitalKind): string {
  return kind === "BLOOD_PRESSURE" ? "Huyết áp" : "Đường huyết";
}

/** Dựng bản ghi đầy đủ (kèm mức & lời khuyên) từ số đo thô. */
export function buildHomeVital(input: {
  id: string;
  kind: VitalKind;
  systolic?: number | null;
  diastolic?: number | null;
  glucose_mmol?: number | null;
  note?: string | null;
  measured_at: string;
  source?: "server" | "local";
}): HomeVital {
  const assessment = assessVital(input);
  return {
    id: input.id,
    kind: input.kind,
    systolic: input.kind === "BLOOD_PRESSURE" ? Number(input.systolic ?? 0) : null,
    diastolic: input.kind === "BLOOD_PRESSURE" ? Number(input.diastolic ?? 0) : null,
    glucose_mmol: input.kind === "BLOOD_SUGAR" ? Number(input.glucose_mmol ?? 0) : null,
    level: assessment.level,
    message: assessment.message,
    note: (input.note ?? "").trim(),
    measured_at: input.measured_at,
    source: input.source ?? "server",
  };
}
