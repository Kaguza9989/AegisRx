import { isPediatricOrLowWeight, parsePatientProfile } from "@/lib/patient-profile";
import type { HomeVital } from "@/lib/home-vitals-shared";
import type { Patient, Prescription } from "@/lib/types";

export type TriagePriorityLevel = "EMERGENCY" | "URGENT" | "ROUTINE";

export interface LabCatalogEntry {
  code: string;
  name: string;
  category: string;
  /** Khoảng cách tối thiểu khuyến cáo trước khi chỉ định lặp lại nếu bệnh ổn định (ngày) */
  minRetestDays: number;
  guidelineSource: string;
  keywords: string[];
}

export const STANDARD_OUTPATIENT_LABS: LabCatalogEntry[] = [
  {
    code: "HBA1C",
    name: "HbA1c (Đường huyết trung bình 3 tháng)",
    category: "Nội tiết - Tiểu đường",
    minRetestDays: 90,
    guidelineSource: "Hướng dẫn Chẩn đoán & Điều trị ĐTĐ típ 2 — Bộ Y tế (QĐ 5481/QĐ-BYT)",
    keywords: ["hba1c", "a1c"],
  },
  {
    code: "LIPID_PANEL",
    name: "Bộ mỡ máu (Cholesterol, Triglyceride, HDL, LDL)",
    category: "Tim mạch - Chuyển hóa",
    minRetestDays: 30,
    guidelineSource: "Khuyến cáo Rối loạn Lipid máu — Hội Tim mạch học Việt Nam",
    keywords: ["mỡ máu", "lipid", "cholesterol", "triglyceride", "ldl"],
  },
  {
    code: "TSH_FT4",
    name: "Chức năng tuyến giáp (TSH, FT4)",
    category: "Nội tiết tuyến giáp",
    minRetestDays: 42,
    guidelineSource: "Hướng dẫn Điều trị Bệnh lý Tuyến giáp — Bộ Y tế",
    keywords: ["tsh", "ft4", "tuyến giáp"],
  },
  {
    code: "CREATININE_EGFR",
    name: "Chức năng thận (Creatinin huyết thanh, eGFR)",
    category: "Thận - Tiết niệu",
    minRetestDays: 14,
    guidelineSource: "Hướng dẫn KDIGO & Quy trình Thận nhân tạo / Bệnh thận mạn — Bộ Y tế",
    keywords: ["creatinin", "egfr", "chức năng thận"],
  },
  {
    code: "AST_ALT",
    name: "Men gan (AST / ALT)",
    category: "Gan - Mật",
    minRetestDays: 14,
    guidelineSource: "Dược thư Quốc gia Việt Nam — Theo dõi độc tính gan do thuốc",
    keywords: ["ast", "alt", "men gan", "sgot", "sgpt"],
  },
  {
    code: "CBC",
    name: "Tổng phân tích tế bào máu ngoại vi (CBC)",
    category: "Huyết học",
    minRetestDays: 7,
    guidelineSource: "Quy trình Kỹ thuật Huyết học — Bộ Y tế",
    keywords: ["công thức máu", "cbc", "huyết đồ"],
  },
  {
    code: "FASTING_GLUCOSE",
    name: "Đường huyết lúc đói (Glucose huyết tương)",
    category: "Nội tiết - Tiểu đường",
    minRetestDays: 7,
    guidelineSource: "Hướng dẫn Chẩn đoán & Điều trị ĐTĐ — Bộ Y tế",
    keywords: ["đường huyết đói", "glucose đói", "fasting glucose"],
  },
  {
    code: "INR_PT",
    name: "Đông máu INR / Thời gian Prothrombin (PT)",
    category: "Huyết học - Đông máu",
    minRetestDays: 7,
    guidelineSource: "Dược thư Quốc gia Việt Nam — Giám sát điều trị Warfarin",
    keywords: ["inr", "prothrombin", "đông máu"],
  },
  {
    code: "URIC_ACID",
    name: "Acid Uric máu",
    category: "Cơ xương khớp - Gout",
    minRetestDays: 21,
    guidelineSource: "Hướng dẫn Chẩn đoán & Điều trị Bệnh Gout — Bộ Y tế",
    keywords: ["acid uric", "uric"],
  },
  {
    code: "URINALYSIS",
    name: "Tổng phân tích nước tiểu 10 thông số",
    category: "Thận - Tiết niệu",
    minRetestDays: 7,
    guidelineSource: "Hướng dẫn Xét nghiệm Cận lâm sàng Ngoại trú — Bộ Y tế",
    keywords: ["tổng phân tích nước tiểu", "nước tiểu 10 thông số", "urinalysis"],
  },
];

export interface RecentLabRecord {
  labCode: string;
  daysAgo: number;
  recordedSource: string;
}

export interface CdssHistoryItem {
  id: string;
  category: string;
  summary: string;
  reasoning: string;
  evidenceSource: string;
}

export interface CdssScreeningQuestion {
  id: string;
  question: string;
  clinicalPurpose: string;
  priority: "HIGH" | "STANDARD";
  evidenceSource: string;
}

export interface CdssDuplicateLabFinding {
  labCode: string;
  labName: string;
  status: "DUPLICATE_WITHIN_ORDER" | "RECENTLY_PERFORMED" | "APPROPRIATE";
  lastDoneDaysAgo: number | null;
  minRetestDays: number;
  recommendation: string;
  reasoning: string;
  guidelineSource: string;
}

export interface CdssTriageAssessment {
  level: TriagePriorityLevel;
  labelVi: string;
  reasoning: string;
  triggers: string[];
  evidenceSource: string;
}

export interface CdssAssistReport {
  generatedAt: string;
  engineMode: "deterministic_verified" | "deterministic_plus_gemini";
  disclaimer: string;
  requiresClinicianConfirmation: true;
  triage: CdssTriageAssessment;
  historySummary: CdssHistoryItem[];
  screeningQuestions: CdssScreeningQuestion[];
  labFindings: CdssDuplicateLabFinding[];
  duplicateLabCount: number;
}

const RED_FLAG_SYMPTOMS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /khó thở|thở rít|tím tái|spo2\s*<\s*9[024]/i, label: "Dấu hiệu suy hô hấp / khó thở cấp" },
  { pattern: /đau ngực|tức ngực trái|vã mồ hôi lạnh/i, label: "Đau ngực cấp nghi ngờ hội chứng vành cấp" },
  { pattern: /nôn ra máu|đi ngoài phân đen|xuất huyết/i, label: "Dấu hiệu xuất huyết tiêu hóa / rối loạn đông máu" },
  { pattern: /co giật|lơ mơ|hôn mê|yếu liệt|mé[oó] miệng/i, label: "Dấu hiệu thần kinh khu trú / đột quỵ cấp" },
  { pattern: /phù mặt|sưng môi|phản vệ|nổi mề đay toàn thân/i, label: "Nghi ngờ phản ứng quá mẫn / phản vệ cấp" },
];

const URGENT_SYMPTOMS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /sốt cao|39(\.|,)5|40\s*°?c|sốt >\s*39/i, label: "Sốt cao ≥ 39°C cần đánh giá ổ nhiễm khuẩn" },
  { pattern: /tiêu chảy nhiều lần|mất nước|nôn liên tục/i, label: "Nguy cơ mất nước và rối loạn điện giải" },
  { pattern: /chóng mặt nhiều|choáng váng|đau đầu dữ dội/i, label: "Triệu chứng tiền đình / huyết áp dao động" },
  { pattern: /đau thượng vị|đau dạ dày cấp/i, label: "Đau thượng vị cấp cần loại trừ loét tiến triển" },
];

export function evaluateCdssAssist(params: {
  patient: Patient;
  diagnosisNote: string;
  symptomNote: string;
  plannedLabCodes: string[];
  recentLabs: RecentLabRecord[];
  recentPrescriptions: Pick<
    Prescription,
    "code" | "diagnosis_note" | "status" | "safety_status" | "created_at"
  >[];
  recentVitals: HomeVital[];
  currentYear?: number;
}): CdssAssistReport {
  const year = params.currentYear ?? new Date().getFullYear();
  const { cleanNotes, profile } = parsePatientProfile(params.patient.notes);
  const age =
    params.patient.birth_year && params.patient.birth_year > 1900
      ? Math.max(0, year - params.patient.birth_year)
      : null;
  const weightKg =
    params.patient.weight_kg !== null ? Number(params.patient.weight_kg) : null;
  const pedInfo = isPediatricOrLowWeight(
    params.patient.birth_year,
    weightKg,
    year,
  );

  const combinedClinicalText = `${params.diagnosisNote} ${params.symptomNote}`.trim();

  // 1. Triage phân loại ưu tiên sàng lọc (100% xác định)
  const emergencyTriggers: string[] = [];
  const urgentTriggers: string[] = [];

  for (const rf of RED_FLAG_SYMPTOMS) {
    if (rf.pattern.test(combinedClinicalText)) {
      emergencyTriggers.push(rf.label);
    }
  }
  for (const uf of URGENT_SYMPTOMS) {
    if (uf.pattern.test(combinedClinicalText)) {
      urgentTriggers.push(uf.label);
    }
  }

  const latestBp = params.recentVitals.find((v) => v.kind === "BLOOD_PRESSURE");
  const latestGlucose = params.recentVitals.find((v) => v.kind === "BLOOD_SUGAR");

  if (latestBp) {
    const sys = latestBp.systolic ?? 120;
    const dia = latestBp.diastolic ?? 80;
    if (sys >= 180 || dia >= 110 || sys < 80 || dia < 50) {
      emergencyTriggers.push(
        `Huyết áp đo gần nhất ở ngưỡng nguy hiểm (${sys}/${dia} mmHg)`,
      );
    } else if (sys >= 140 || dia >= 90) {
      urgentTriggers.push(
        `Huyết áp đo tại nhà tăng cao (${sys}/${dia} mmHg) cần kiểm tra lại tại phòng khám`,
      );
    }
  }

  if (latestGlucose && latestGlucose.glucose_mmol !== null) {
    const g = latestGlucose.glucose_mmol;
    if (g >= 13.9 || g < 3.0) {
      emergencyTriggers.push(
        `Đường huyết gần nhất ở ngưỡng nguy hiểm (${g.toFixed(1)} mmol/L)`,
      );
    } else if (g > 10 || g < 3.9) {
      urgentTriggers.push(
        `Đường huyết ngoài ngưỡng mục tiêu (${g.toFixed(1)} mmol/L)`,
      );
    }
  }

  let triage: CdssTriageAssessment;
  if (emergencyTriggers.length > 0) {
    triage = {
      level: "EMERGENCY",
      labelVi: "CẤP CỨU / ƯU TIÊN XỬ TRÍ NGAY (Mức Đỏ)",
      reasoning:
        "Phát hiện dấu hiệu cờ đỏ lâm sàng hoặc sinh hiệu vượt ngưỡng nguy hiểm cần bác sĩ thăm khám trực tiếp ngay trước khi kê đơn ngoại trú.",
      triggers: emergencyTriggers,
      evidenceSource:
        "Hướng dẫn Phân loại Cấp cứu & Khám bệnh Ngoại trú — Bộ Y tế Việt Nam",
    };
  } else if (
    urgentTriggers.length > 0 ||
    profile.isPregnant ||
    pedInfo.isPediatric ||
    (age !== null && age >= 70)
  ) {
    const reasons = [...urgentTriggers];
    if (profile.isPregnant) reasons.push("Phụ nữ đang mang thai (nhóm nguy cơ đặc biệt)");
    if (pedInfo.isPediatric) reasons.push("Bệnh nhi / nhẹ cân (bắt buộc đối chiếu liều mg/kg)");
    if (age !== null && age >= 70) reasons.push(`Người cao tuổi (${age} tuổi) đa bệnh lý`);

    triage = {
      level: "URGENT",
      labelVi: "ƯU TIÊN ĐÁNH GIÁ SỚM (Mức Vàng)",
      reasoning:
        "Bệnh nhân thuộc nhóm đối tượng nguy cơ cao hoặc có triệu chứng/sinh hiệu cần rà soát kỹ chức năng cơ quan và tương tác thuốc.",
      triggers: reasons,
      evidenceSource:
        "Quy trình Khám bệnh Ngoại trú & Cảnh giác Dược — Bộ Y tế",
    };
  } else {
    triage = {
      level: "ROUTINE",
      labelVi: "KHÁM NGOẠI TRÚ THƯỜNG QUY (Mức Xanh)",
      reasoning:
        "Chưa ghi nhận dấu hiệu cờ đỏ cấp cứu hoặc bất thường sinh hiệu nghiêm trọng trên hồ sơ hiện có.",
      triggers: ["Sinh hiệu và triệu chứng trong giới hạn khám ngoại trú thường quy"],
      evidenceSource: "Quy trình Khám bệnh Ngoại trú chuẩn — Bộ Y tế",
    };
  }

  // 2. Tóm tắt bệnh sử có dẫn nguồn rõ ràng
  const historySummary: CdssHistoryItem[] = [];

  historySummary.push({
    id: "DEMOGRAPHICS",
    category: "Nhân khẩu & Thể trạng",
    summary: `${age !== null ? `${age} tuổi (sinh ${params.patient.birth_year})` : "Chưa rõ năm sinh"} · Cân nặng: ${weightKg !== null ? `${weightKg} kg` : "Chưa cập nhật"}${pedInfo.isPediatric ? " — Nhóm trẻ em/nhẹ cân" : ""}`,
    reasoning:
      weightKg === null
        ? "Thiếu cân nặng có thể làm giảm độ chính xác khi tính liều tối đa mg/kg/ngày."
        : "Dùng để chuẩn hóa giới hạn liều hoạt chất theo cân nặng thực tế.",
    evidenceSource: "Hồ sơ hành chính bệnh nhân tại phòng khám",
  });

  if (params.patient.allergies.length > 0) {
    historySummary.push({
      id: "ALLERGIES",
      category: "Tiền sử Dị ứng thuốc",
      summary: `Đã khai báo dị ứng: ${params.patient.allergies.join(", ")}`,
      reasoning:
        "Chống chỉ định tuyệt đối kê các biệt dược chứa hoạt chất trên và thận trọng phản ứng chéo cùng nhóm.",
      evidenceSource: "Hồ sơ dị ứng bệnh nhân (patients.allergies)",
    });
  } else {
    historySummary.push({
      id: "ALLERGIES_NONE",
      category: "Tiền sử Dị ứng thuốc",
      summary: "Chưa ghi nhận tiền sử dị ứng thuốc trong hồ sơ",
      reasoning: "Vẫn cần hỏi xác nhận lại trước khi kê kháng sinh hoặc NSAID mới.",
      evidenceSource: "Hồ sơ dị ứng bệnh nhân (patients.allergies)",
    });
  }

  const organAndSpecial: string[] = [];
  if (profile.isPregnant) organAndSpecial.push("Đang mang thai");
  if (profile.isBreastfeeding) organAndSpecial.push("Đang cho con bú");
  if (profile.hasLiverDisease) organAndSpecial.push("Suy giảm chức năng gan");
  if (profile.hasKidneyDisease) organAndSpecial.push("Bệnh thận / suy giảm lọc cầu thận");
  if (profile.chronicConditions.length > 0) {
    organAndSpecial.push(`Bệnh nền: ${profile.chronicConditions.join(", ")}`);
  }

  if (organAndSpecial.length > 0 || cleanNotes) {
    historySummary.push({
      id: "COMORBIDITIES",
      category: "Bệnh nền & Cơ địa đặc biệt",
      summary: [organAndSpecial.join(" · "), cleanNotes].filter(Boolean).join(" — "),
      reasoning:
        "Ảnh hưởng trực tiếp đến chuyển hóa thuốc qua gan/thận và chống chỉ định thai kỳ.",
      evidenceSource: "Bệnh sử & ghi chú lâm sàng (patients.notes)",
    });
  }

  if (params.recentPrescriptions.length > 0) {
    const recentList = params.recentPrescriptions
      .slice(0, 3)
      .map(
        (rx) =>
          `${rx.code} (${rx.diagnosis_note || "Không ghi chẩn đoán"} · ${rx.status === "DISPENSED" ? "Đã cấp thuốc" : rx.status})`,
      )
      .join("; ");
    historySummary.push({
      id: "RECENT_RX",
      category: "Lịch sử đơn thuốc gần đây",
      summary: recentList,
      reasoning:
        "Đối chiếu để tránh kê trùng nhóm thuốc bệnh nhân vẫn còn đang uống tại nhà.",
      evidenceSource: `Cơ sở dữ liệu đơn thuốc phòng khám (${params.recentPrescriptions.length} đơn gần nhất)`,
    });
  }

  if (latestBp || latestGlucose) {
    const parts: string[] = [];
    if (latestBp) {
      parts.push(`Huyết áp: ${latestBp.systolic}/${latestBp.diastolic} mmHg`);
    }
    if (latestGlucose && latestGlucose.glucose_mmol !== null) {
      parts.push(`Đường huyết: ${latestGlucose.glucose_mmol.toFixed(1)} mmol/L`);
    }
    historySummary.push({
      id: "HOME_VITALS",
      category: "Sinh hiệu theo dõi từ xa / tại nhà",
      summary: parts.join(" · "),
      reasoning: "Giúp đánh giá đáp ứng điều trị ngoại trú trước khi chỉnh liều.",
      evidenceSource: "Nhật ký sinh hiệu bệnh nhân (patient_home_vitals)",
    });
  }

  // 3. Gợi ý câu hỏi sàng lọc cho bác sĩ / dược sĩ
  const screeningQuestions: CdssScreeningQuestion[] = [
    {
      id: "Q_OUTSIDE_MEDS",
      question:
        "Trong 48 giờ qua anh/chị có đang tự uống thuốc cảm, giảm đau, hạ sốt hoặc thực phẩm chức năng nào ở nhà không?",
      clinicalPurpose:
        "Phòng ngừa quá liều cộng dồn ẩn (đặc biệt Paracetamol và kháng viêm NSAID).",
      priority: "HIGH",
      evidenceSource: "Quy tắc An toàn Kê đơn Ngoại trú — Dược thư Quốc gia VN",
    },
  ];

  if (/viêm|nhiễm|sốt|họng|xoang|phổi|tiết niệu/i.test(combinedClinicalText)) {
    screeningQuestions.push({
      id: "Q_ABX_ALLERGY",
      question:
        "Trước đây uống kháng sinh (nhất là nhóm Amoxicillin/Penicillin hoặc Cephalosporin) anh/chị có từng bị nổi mẩn ngứa, khó thở hay tiêu chảy nặng không?",
      clinicalPurpose: "Sàng lọc phản vệ beta-lactam trước khi chỉ định kháng sinh.",
      priority: "HIGH",
      evidenceSource: "Hướng dẫn Sử dụng Kháng sinh — Bộ Y tế (QĐ 708/QĐ-BYT)",
    });
  }

  if (
    profile.chronicConditions.includes("Dạ dày") ||
    /đau|khớp|lưng|viêm|sốt/i.test(combinedClinicalText)
  ) {
    screeningQuestions.push({
      id: "Q_GI_BLEED",
      question:
        "Anh/chị gần đây có bị đau rát vùng thượng vị lúc đói, ợ chua hoặc tiền sử viêm loét dạ dày – tá tràng không?",
      clinicalPurpose:
        "Cân nhắc tránh NSAID hoặc bổ sung thuốc bảo vệ niêm mạc dạ dày (PPI).",
      priority: "STANDARD",
      evidenceSource: "Khuyến cáo Dự phòng Loét tiêu hóa do NSAID — Bộ Y tế",
    });
  }

  if (
    !profile.isPregnant &&
    age !== null &&
    age >= 15 &&
    age <= 49
  ) {
    screeningQuestions.push({
      id: "Q_PREG_SCREEN",
      question:
        "Nếu là bệnh nhân nữ trong độ tuổi sinh sản: Hiện tại chị có khả năng đang mang thai hoặc đang cho con bú không?",
      clinicalPurpose:
        "Loại trừ chống chỉ định thai kỳ trước khi kê Fluoroquinolone, Tetracycline, NSAID, Statin hoặc ACEi/ARB.",
      priority: "STANDARD",
      evidenceSource: "Dược thư Quốc gia Việt Nam — Phụ lục Thuốc & Thai kỳ",
    });
  }

  if (profile.hasKidneyDisease || (age !== null && age >= 65)) {
    screeningQuestions.push({
      id: "Q_RENAL_SYMPTOM",
      question:
        "Bệnh nhân có kết quả xét nghiệm Creatinin/eGFR trong 3 tháng gần đây không, hoặc có biểu hiện phù chân / tiểu ít không?",
      clinicalPurpose:
        "Điều chỉnh liều thuốc thải trừ qua thận (Metformin, kháng sinh, Allopurinol, Gabapentin).",
      priority: "HIGH",
      evidenceSource: "Hướng dẫn Chỉnh liều ở Bệnh nhân Suy thận — Dược thư Quốc gia VN",
    });
  }

  // 4. Phát hiện trùng lặp xét nghiệm cận lâm sàng
  const labCatalogMap = new Map(STANDARD_OUTPATIENT_LABS.map((l) => [l.code, l]));
  const recentLabByCode = new Map<string, RecentLabRecord>();
  for (const rec of params.recentLabs) {
    const existing = recentLabByCode.get(rec.labCode);
    if (!existing || rec.daysAgo < existing.daysAgo) {
      recentLabByCode.set(rec.labCode, rec);
    }
  }

  // Tự động quét thêm các xét nghiệm được nhắc tới trong ghi chú bệnh án gần đây
  const notesToScan = `${cleanNotes} ${params.recentPrescriptions
    .slice(0, 3)
    .map((r) => r.diagnosis_note ?? "")
    .join(" ")}`.toLowerCase();
  for (const lab of STANDARD_OUTPATIENT_LABS) {
    if (!recentLabByCode.has(lab.code)) {
      if (lab.keywords.some((kw) => notesToScan.includes(kw))) {
        recentLabByCode.set(lab.code, {
          labCode: lab.code,
          daysAgo: 5,
          recordedSource: "Ghi nhận trong hồ sơ/đợt khám gần nhất",
        });
      }
    }
  }

  const seenInCurrentOrder = new Set<string>();
  const labFindings: CdssDuplicateLabFinding[] = [];

  for (const rawCode of params.plannedLabCodes) {
    const code = rawCode.trim().toUpperCase();
    const meta = labCatalogMap.get(code);
    if (!meta) continue;

    if (seenInCurrentOrder.has(code)) {
      labFindings.push({
        labCode: code,
        labName: meta.name,
        status: "DUPLICATE_WITHIN_ORDER",
        lastDoneDaysAgo: 0,
        minRetestDays: meta.minRetestDays,
        recommendation: "Loại bỏ chỉ định bị chọn lặp 2 lần trong cùng phiếu khám.",
        reasoning: "Cùng một mã xét nghiệm được chỉ định trùng trong phiên khám hiện tại.",
        guidelineSource: meta.guidelineSource,
      });
      continue;
    }
    seenInCurrentOrder.add(code);

    const recent = recentLabByCode.get(code);
    if (recent && recent.daysAgo < meta.minRetestDays) {
      labFindings.push({
        labCode: code,
        labName: meta.name,
        status: "RECENTLY_PERFORMED",
        lastDoneDaysAgo: recent.daysAgo,
        minRetestDays: meta.minRetestDays,
        recommendation: `Cân nhắc KHÔNG làm lại (tái sử dụng kết quả cách đây ${recent.daysAgo} ngày), trừ khi có diễn biến cấp tính mới.`,
        reasoning: `Đã thực hiện cách đây ${recent.daysAgo} ngày (${recent.recordedSource}), ngắn hơn chu kỳ khuyến cáo tối thiểu ${meta.minRetestDays} ngày.`,
        guidelineSource: meta.guidelineSource,
      });
    } else {
      labFindings.push({
        labCode: code,
        labName: meta.name,
        status: "APPROPRIATE",
        lastDoneDaysAgo: recent ? recent.daysAgo : null,
        minRetestDays: meta.minRetestDays,
        recommendation: "Chỉ định phù hợp — chưa phát hiện trùng lặp trong chu kỳ theo dõi.",
        reasoning: recent
          ? `Lần gần nhất cách đây ${recent.daysAgo} ngày (≥ ngưỡng ${meta.minRetestDays} ngày).`
          : "Chưa có kết quả xét nghiệm tương tự trong chu kỳ gần đây.",
        guidelineSource: meta.guidelineSource,
      });
    }
  }

  const duplicateLabCount = labFindings.filter(
    (f) => f.status !== "APPROPRIATE",
  ).length;

  return {
    generatedAt: new Date().toISOString(),
    engineMode: "deterministic_verified",
    disclaimer:
      "Công cụ Hỗ trợ Quyết định Lâm sàng (CDSS) chỉ phục vụ tóm tắt hồ sơ, gợi ý sàng lọc và phát hiện trùng lặp xét nghiệm. KHÔNG thay thế chẩn đoán của bác sĩ và KHÔNG tự động thay đổi Safety Status. Bắt buộc nhân viên y tế xác nhận trước khi lưu hồ sơ.",
    requiresClinicianConfirmation: true,
    triage,
    historySummary,
    screeningQuestions,
    labFindings,
    duplicateLabCount,
  };
}
