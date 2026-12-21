import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { getClinicLegalProfile, type ClinicDoctor } from "@/lib/clinic-legal";
import type {
  ClinicalAlertSeverity,
  ClinicalAlertType,
  SafetyReport,
} from "@/lib/clinical/safety-engine";
import { persistHomeVital, loadPatientHomeVitals } from "@/lib/home-vitals";
import { addDaysIso, mergePrescriptionMeta } from "@/lib/prescription-meta";
import { isMissingSchemaError } from "@/lib/schema-compat";
import { normalizeVietnameseSearch } from "@/lib/patient-dedup";
import { appendAuditLog } from "@/lib/security/crypto";
import type { Json } from "@/lib/types";

/**
 * Dữ liệu vận hành mẫu cho Trang Tổng quan: 7 ngày gần nhất có khoảng 33 đơn
 * phân bổ đều, trong đó 5 đơn bị hệ thống cảnh báo/chặn.
 * - Chỉ THÊM mới, không bao giờ sửa/xóa dữ liệu thật.
 * - Bỏ qua nếu phòng khám đã có nhiều đơn thật (đang vận hành thực tế).
 */

type DemoSafety = "SAFE" | "WARNING" | "CRITICAL_OVERRIDE";
type PatientKey = "HOA" | "MINH" | "HA" | "BAO" | "OTHER";

interface DemoItemSpec {
  code: string;
  perTake: number;
  perDay: number;
  days: number;
}

interface DemoAlertSpec {
  type: ClinicalAlertType;
  severity: ClinicalAlertSeverity;
  title: string;
  description: string;
  advice: string;
  ingredients: string[];
}

interface DemoTemplate {
  patient: PatientKey;
  diagnosis: string;
  items: DemoItemSpec[];
  safety: DemoSafety;
  doctor: 0 | 1;
  followUpDays?: number;
  alert?: DemoAlertSpec;
  overrideReason?: string;
}

const T: Record<string, DemoTemplate> = {
  T1: {
    patient: "MINH",
    diagnosis: "Tăng huyết áp, đái tháo đường típ 2 — tái khám định kỳ",
    items: [
      { code: "AMLOR_5", perTake: 1, perDay: 1, days: 30 },
      { code: "GLUCOPHAGE_850", perTake: 1, perDay: 2, days: 30 },
    ],
    safety: "SAFE",
    doctor: 0,
    followUpDays: 30,
  },
  T2: {
    patient: "OTHER",
    diagnosis: "Viêm dạ dày, trào ngược dạ dày thực quản",
    items: [{ code: "LOSEC_20", perTake: 1, perDay: 1, days: 14 }],
    safety: "SAFE",
    doctor: 0,
    followUpDays: 14,
  },
  T3: {
    patient: "OTHER",
    diagnosis: "Viêm họng cấp do vi khuẩn",
    items: [
      { code: "AUGMENTIN_625", perTake: 1, perDay: 2, days: 7 },
      { code: "HAPACOL_650", perTake: 1, perDay: 3, days: 5 },
    ],
    safety: "SAFE",
    doctor: 1,
  },
  T4: {
    patient: "OTHER",
    diagnosis: "Nhiễm khuẩn đường tiết niệu",
    items: [{ code: "CIPROBAY_500", perTake: 1, perDay: 2, days: 7 }],
    safety: "SAFE",
    doctor: 0,
  },
  T5: {
    patient: "OTHER",
    diagnosis: "Cảm cúm, sốt nhẹ",
    items: [{ code: "PANADOL_EXTRA", perTake: 1, perDay: 3, days: 4 }],
    safety: "SAFE",
    doctor: 1,
  },
  T6: {
    patient: "OTHER",
    diagnosis: "Đau lưng, viêm cơ xương khớp",
    items: [
      { code: "BRUFEN_400", perTake: 1, perDay: 3, days: 5 },
      { code: "LOSEC_20", perTake: 1, perDay: 1, days: 5 },
    ],
    safety: "SAFE",
    doctor: 0,
  },
  T7: {
    patient: "MINH",
    diagnosis: "Tăng huyết áp, dự phòng biến cố tim mạch",
    items: [
      { code: "ASPIRIN_81", perTake: 1, perDay: 1, days: 30 },
      { code: "AMLOR_5", perTake: 1, perDay: 1, days: 30 },
    ],
    safety: "SAFE",
    doctor: 0,
    followUpDays: 30,
  },
  T8: {
    patient: "OTHER",
    diagnosis: "Suy giáp — tái khám định kỳ",
    items: [{ code: "BERLTHYROX_100", perTake: 1, perDay: 1, days: 30 }],
    safety: "SAFE",
    doctor: 0,
    followUpDays: 30,
  },
  T9: {
    patient: "HA",
    diagnosis: "Khám thai định kỳ tuần 24 — bổ sung canxi",
    items: [{ code: "CALCIUM_D3", perTake: 1, perDay: 1, days: 30 }],
    safety: "SAFE",
    doctor: 1,
    followUpDays: 14,
  },
  T10: {
    patient: "OTHER",
    diagnosis: "Đái tháo đường típ 2",
    items: [{ code: "GLUCOPHAGE_850", perTake: 1, perDay: 2, days: 30 }],
    safety: "SAFE",
    doctor: 0,
    followUpDays: 30,
  },
  T11: {
    patient: "OTHER",
    diagnosis: "Viêm xoang cấp",
    items: [
      { code: "AUGMENTIN_625", perTake: 1, perDay: 2, days: 10 },
      { code: "DECOLGEN_FORTE", perTake: 1, perDay: 3, days: 5 },
    ],
    safety: "SAFE",
    doctor: 1,
  },
  T12: {
    patient: "OTHER",
    diagnosis: "Viêm loét dạ dày – tá tràng",
    items: [
      { code: "LOSEC_20", perTake: 1, perDay: 2, days: 14 },
      { code: "AUGMENTIN_625", perTake: 1, perDay: 2, days: 14 },
    ],
    safety: "SAFE",
    doctor: 0,
    followUpDays: 14,
  },
  F1: {
    patient: "OTHER",
    diagnosis: "Cảm cúm, sốt cao",
    items: [
      { code: "PANADOL_EXTRA", perTake: 1, perDay: 3, days: 3 },
      { code: "DECOLGEN_FORTE", perTake: 1, perDay: 3, days: 3 },
    ],
    safety: "WARNING",
    doctor: 1,
    alert: {
      type: "DUPLICATE_INGREDIENT",
      severity: "WARNING",
      title: "Trùng hoạt chất Paracetamol",
      description:
        "Panadol Extra và Decolgen Forte cùng chứa Paracetamol, tổng liều trong ngày gần chạm mức tối đa.",
      advice:
        "Chỉ nên dùng một trong hai thuốc, hoặc uống cách nhau tối thiểu 6 giờ và theo dõi tổng liều.",
      ingredients: ["PARACETAMOL"],
    },
    overrideReason:
      "Sốt cao 39 độ, đã hướng dẫn uống cách nhau tối thiểu 6 giờ, tổng Paracetamol dưới 3 g/ngày.",
  },
  F2: {
    patient: "MINH",
    diagnosis: "Đau khớp gối, theo dõi chức năng thận",
    items: [{ code: "BRUFEN_400", perTake: 1, perDay: 3, days: 5 }],
    safety: "WARNING",
    doctor: 0,
    followUpDays: 7,
    alert: {
      type: "ORGAN_IMPAIRMENT",
      severity: "WARNING",
      title: "Thuốc giảm đau kháng viêm ở người có bệnh thận",
      description:
        "Ibuprofen có thể làm nặng thêm chức năng thận ở người đã có bệnh thận.",
      advice:
        "Chỉ dùng ngắn ngày, uống sau ăn, uống đủ nước và theo dõi chức năng thận.",
      ingredients: ["IBUPROFEN"],
    },
    overrideReason:
      "Đau khớp gối nhiều, chỉ dùng ngắn ngày 5 ngày sau ăn, hẹn xét nghiệm creatinin khi tái khám.",
  },
  F3: {
    patient: "BAO",
    diagnosis: "Sốt siêu vi — trẻ 18 kg",
    items: [{ code: "EFFERALGAN_500", perTake: 0.5, perDay: 3, days: 3 }],
    safety: "WARNING",
    doctor: 1,
    followUpDays: 3,
    alert: {
      type: "PEDIATRIC_WEIGHT",
      severity: "WARNING",
      title: "Trẻ nhỏ cần tính liều theo cân nặng",
      description:
        "Bé nặng 18 kg, mỗi lần chỉ dùng nửa viên để không vượt liều tối đa theo cân nặng.",
      advice: "Mỗi lần uống cách nhau ít nhất 6 giờ và không quá 3 lần mỗi ngày.",
      ingredients: ["PARACETAMOL"],
    },
    overrideReason:
      "Đã tính liều 15 mg/kg/lần cho bé 18 kg, cha mẹ đã được hướng dẫn cách chia liều.",
  },
  F4: {
    patient: "HA",
    diagnosis: "Đau răng cấp khi đang mang thai",
    items: [{ code: "BRUFEN_400", perTake: 1, perDay: 3, days: 2 }],
    safety: "CRITICAL_OVERRIDE",
    doctor: 1,
    alert: {
      type: "PREGNANCY_LACTATION",
      severity: "CRITICAL",
      title: "Chống chỉ định khi đang mang thai",
      description:
        "Ibuprofen thuộc nhóm kháng viêm có nguy cơ cho thai nhi, nhất là ở những tháng cuối.",
      advice:
        "Ưu tiên Paracetamol; chỉ dùng ngắn ngày khi bác sĩ đã cân nhắc kỹ nguy cơ.",
      ingredients: ["IBUPROFEN"],
    },
    overrideReason:
      "Đau răng cấp không đáp ứng Paracetamol, đã trao đổi nguy cơ với bệnh nhân, chỉ dùng 2 ngày và hẹn nha khoa xử trí.",
  },
  F5: {
    patient: "HOA",
    diagnosis: "Viêm phổi cộng đồng",
    items: [{ code: "AUGMENTIN_625", perTake: 1, perDay: 2, days: 7 }],
    safety: "CRITICAL_OVERRIDE",
    doctor: 0,
    followUpDays: 7,
    alert: {
      type: "ALLERGY",
      severity: "CRITICAL",
      title: "Bệnh nhân dị ứng Amoxicillin",
      description:
        "Augmentin có chứa Amoxicillin, bệnh nhân có tiền sử dị ứng thuốc nhóm này.",
      advice:
        "Không nên dùng; cân nhắc kháng sinh khác không cùng nhóm với Amoxicillin.",
      ingredients: ["AMOXICILLIN"],
    },
    overrideReason:
      "Đã thử test da âm tính, theo dõi sát 2 giờ đầu tại phòng khám và có sẵn phác đồ xử trí phản vệ.",
  },
};

/** Kế hoạch theo ngày (0 = hôm nay). Đơn bị cảnh báo luôn xếp đầu danh sách. */
const DAY_PLAN: Record<number, string[]> = {
  6: ["T3", "T1", "T6", "T5"],
  5: ["F2", "T2", "T10", "T4", "T8"],
  4: ["F5", "T11", "T7", "T9"],
  3: ["T12", "T3", "T6", "T1", "T5"],
  2: ["F1", "F4", "T4", "T10", "T2"],
  1: ["T8", "T11", "T7", "T6"],
  0: ["F3", "T1", "T12", "T11", "T3", "T7"],
};

const BUSY_CLINIC_THRESHOLD = 40;
const COUNSELING_DEFAULT =
  "Uống thuốc đúng giờ theo lịch trong sổ thuốc và uống đủ nước. Liên hệ ngay phòng khám nếu xuất hiện nổi mẩn, khó thở hoặc đau bụng nhiều.";

const checkedDayByClinic = new Map<string, string>();
const vitalsCheckedClinics = new Set<string>();

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function vnNow(): Date {
  return new Date(Date.now() + 7 * 60 * 60 * 1000);
}

function vnDateStr(offsetDaysBack: number): string {
  const d = vnNow();
  d.setUTCDate(d.getUTCDate() - offsetDaysBack);
  return d.toISOString().slice(0, 10);
}

function toVnDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Date(ms + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function minutesToIso(dateStr: string, minutes: number): string {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${dateStr}T${pad2(Math.floor(m / 60))}:${pad2(m % 60)}:00+07:00`;
}

/** Giờ tạo đơn: các ngày trước rải đều 08:10–17:40; hôm nay rải đều đến hiện tại. */
function buildTimeSlots(offset: number, count: number): number[] {
  const slots: number[] = [];
  if (offset > 0) {
    const start = 8 * 60 + 10;
    const span = 9 * 60 + 30;
    for (let i = 0; i < count; i += 1) {
      const base = start + Math.floor((span / count) * i);
      slots.push(base + ((i * 7) % 13));
    }
    return slots;
  }
  const now = vnNow();
  const nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  const end = Math.max(5, nowMin - 3);
  const start = Math.max(0, Math.min(7 * 60, end - 60));
  for (let i = 0; i < count; i += 1) {
    slots.push(
      count === 1 ? end : Math.floor(start + ((end - start) / (count - 1)) * i),
    );
  }
  return slots;
}

interface PatientLite {
  id: string;
  full_name: string;
  allergies: string[] | null;
}

interface DrugLite {
  id: string;
  code: string;
  brand_name: string;
  unit: string;
  unit_price: number;
}

function resolvePatients(patients: PatientLite[]) {
  const seenNames = new Set<string>();
  const uniquePatients: PatientLite[] = [];
  for (const p of patients) {
    const key = normalizeVietnameseSearch(p.full_name);
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    uniquePatients.push(p);
  }
  const byName = (name: string) =>
    uniquePatients.find(
      (p) => normalizeVietnameseSearch(p.full_name) === normalizeVietnameseSearch(name),
    );
  const hoa = byName("Nguyễn Văn Hòa");
  const minh = byName("Trần Văn Minh");
  const ha = byName("Phạm Thu Hà");
  const bao = byName("Bé Lê Gia Bảo");
  const special = new Set([hoa?.id, minh?.id, ha?.id, bao?.id]);
  const others = uniquePatients.filter(
    (p) => !special.has(p.id) && (p.allergies ?? []).length === 0,
  );
  const adultPool =
    others.length > 0 ? others : minh ? [minh] : uniquePatients;
  return { hoa, minh, ha, bao, adultPool };
}

function buildSafetyReport(
  template: DemoTemplate,
  drugNames: string[],
): SafetyReport {
  const overall =
    template.safety === "SAFE"
      ? "SAFE"
      : template.safety === "WARNING"
        ? "WARNING"
        : "CRITICAL";
  const alerts = template.alert
    ? [
        {
          id: `mau-${template.patient}-${template.alert.type}`,
          type: template.alert.type,
          severity: template.alert.severity,
          title: template.alert.title,
          description: template.alert.description,
          clinical_advice: template.alert.advice,
          involved_drugs: drugNames,
          involved_ingredients: template.alert.ingredients,
        },
      ]
    : [];
  return {
    overall_status: overall,
    requires_override: overall !== "SAFE",
    summary_text:
      overall === "SAFE"
        ? "Không phát hiện dị ứng, trùng hoạt chất hay thuốc kỵ nhau trong đơn."
        : (template.alert?.title ?? "Đơn có cảnh báo an toàn."),
    alerts,
    ingredient_doses: [],
    stats: {
      critical_count: template.alert?.severity === "CRITICAL" ? 1 : 0,
      warning_count: template.alert?.severity === "WARNING" ? 1 : 0,
      mild_count: 0,
      drug_count: template.items.length,
      active_ingredient_count: Math.max(1, template.items.length),
    },
  };
}

interface PlannedRx {
  offset: number;
  indexInDay: number;
  template: DemoTemplate;
  patient: PatientLite;
  doctor: ClinicDoctor;
  code: string;
  createdIso: string;
  dateStr: string;
}

type RxInsertRow = Record<string, unknown>;

export async function ensureDemoActivity(
  db: SupabaseClient,
  clinic: { id: string },
  userEmail: string,
): Promise<number> {
  const todayStr = vnDateStr(0);
  if (checkedDayByClinic.get(clinic.id) === todayStr) return 0;

  // 1. Đếm đơn hiện có trong 7 ngày gần nhất
  const sinceIso = `${vnDateStr(6)}T00:00:00+07:00`;
  const { data: existing, error: existingErr } = await db
    .from("prescriptions")
    .select("code, created_at")
    .eq("clinic_id", clinic.id)
    .gte("created_at", sinceIso)
    .limit(1000);

  if (existingErr) return 0;
  const existingRows = (existing ?? []) as Array<{ code: string; created_at: string }>;
  if (existingRows.length >= BUSY_CLINIC_THRESHOLD) {
    checkedDayByClinic.set(clinic.id, todayStr);
    await ensureDemoHomeVitalsTable(db, clinic.id);
    return 0;
  }

  const countByDate = new Map<string, number>();
  const usedCodes = new Set<string>();
  for (const row of existingRows) {
    const d = toVnDate(row.created_at);
    countByDate.set(d, (countByDate.get(d) ?? 0) + 1);
    usedCodes.add(row.code);
  }

  // 2. Dữ liệu tham chiếu
  const [patientsRes, drugsRes, legal] = await Promise.all([
    db
      .from("patients")
      .select("id, full_name, allergies")
      .eq("clinic_id", clinic.id),
    db
      .from("drugs")
      .select("id, code, brand_name, unit, unit_price")
      .eq("is_global", true),
    getClinicLegalProfile(db, clinic.id),
  ]);

  const patients = (patientsRes.data ?? []) as PatientLite[];
  const drugs = (drugsRes.data ?? []) as DrugLite[];
  if (patients.length === 0 || drugs.length === 0) return 0;

  const drugByCode = new Map(drugs.map((d) => [d.code, d]));
  const doctors = legal.doctors.filter((d) => d.is_active);
  const doctorPool = doctors.length > 0 ? doctors : legal.doctors;
  if (doctorPool.length === 0) return 0;

  const resolved = resolvePatients(patients);
  let otherCursor = 0;

  // 3. Lập kế hoạch các đơn còn thiếu theo từng ngày
  const planned: PlannedRx[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dateStr = vnDateStr(offset);
    const keys = DAY_PLAN[offset] ?? [];
    const have = countByDate.get(dateStr) ?? 0;
    const needed = Math.max(0, keys.length - have);
    if (needed === 0) continue;

    const slots = buildTimeSlots(offset, keys.length);
    const compact = dateStr.replaceAll("-", "");
    let seq = 1;

    for (let i = 0; i < needed; i += 1) {
      const template = T[keys[i]];
      if (!template) continue;
      if (!template.items.every((it) => drugByCode.has(it.code))) continue;

      let patient: PatientLite | undefined;
      if (template.patient === "HOA") patient = resolved.hoa;
      else if (template.patient === "MINH") patient = resolved.minh;
      else if (template.patient === "HA") patient = resolved.ha;
      else if (template.patient === "BAO") patient = resolved.bao;
      else {
        patient = resolved.adultPool[otherCursor % resolved.adultPool.length];
        otherCursor += 1;
      }
      // Thiếu hồ sơ mẫu đặc thù thì bỏ qua để không tạo cảnh báo sai người
      if (!patient) continue;

      let code = `RX-${compact}-D${pad2(seq)}`;
      while (usedCodes.has(code)) {
        seq += 1;
        code = `RX-${compact}-D${pad2(seq)}`;
      }
      usedCodes.add(code);
      seq += 1;

      planned.push({
        offset,
        indexInDay: i,
        template,
        patient,
        doctor: doctorPool[template.doctor % doctorPool.length],
        code,
        createdIso: minutesToIso(dateStr, slots[i] ?? slots[0] ?? 9 * 60),
        dateStr,
      });
    }
  }

  if (planned.length === 0) {
    checkedDayByClinic.set(clinic.id, todayStr);
    await ensureDemoHomeVitalsTable(db, clinic.id);
    return 0;
  }

  // 4. Dựng bản ghi đơn thuốc
  const itemSpecsByCode = planned.map((p) =>
    p.template.items.map((it) => {
      const drug = drugByCode.get(it.code)!;
      const quantity = Math.ceil(it.perTake * it.perDay * it.days);
      return { it, drug, quantity };
    }),
  );

  const todayVn = vnDateStr(0);
  const nowHour = vnNow().getUTCHours();

  const buildSampleCheckinsForPlan = (
    p: PlannedRx,
    rxIndex: number,
  ): Record<string, { taken: boolean; taken_at: string }> => {
    const map: Record<string, { taken: boolean; taken_at: string }> = {};
    const maxPerDay = Math.max(...p.template.items.map((i) => i.perDay));
    const maxDays = Math.max(...p.template.items.map((i) => i.days));
    const periods: Array<["MORNING" | "NOON" | "EVENING", number]> = [];
    if (maxPerDay >= 1) periods.push(["MORNING", 7 * 60 + 45]);
    if (maxPerDay >= 3) periods.push(["NOON", 12 * 60 + 30]);
    if (maxPerDay >= 2) periods.push(["EVENING", 19 * 60 + 15]);

    if (p.offset === 0) {
      // Hôm nay: đánh dấu sẵn buổi sáng cho một vài đơn đầu ngày (chừa đơn F3 để thử bấm trực tiếp)
      if (nowHour >= 8 && p.indexInDay > 0 && p.indexInDay <= 4) {
        const ts = minutesToIso(todayVn, 7 * 60 + 30 + rxIndex * 2);
        map[`${todayVn}:MORNING`] = { taken: true, taken_at: ts };
      }
      return map;
    }

    for (let d = p.offset; d >= 0; d -= 1) {
      const dayIndex = p.offset - d;
      if (dayIndex >= maxDays) break;
      const dayStr = vnDateStr(d);
      periods.forEach(([period, minutes], pIdx) => {
        if (dayStr === todayVn) {
          if (period !== "MORNING" || nowHour < 8) return;
        } else if ((dayIndex * 3 + pIdx + rxIndex) % 7 === 0) {
          return;
        }
        const ts = minutesToIso(dayStr, minutes + ((rxIndex * 5) % 20));
        map[`${dayStr}:${period}`] = { taken: true, taken_at: ts };
      });
    }
    return map;
  };

  const sampleCheckinsByCode = new Map<
    string,
    Record<string, { taken: boolean; taken_at: string }>
  >();

  const baseRows: RxInsertRow[] = planned.map((p, idx) => {
    const lines = itemSpecsByCode[idx];
    const total = lines.reduce(
      (sum, l) => sum + l.quantity * Number(l.drug.unit_price),
      0,
    );
    const flagged = p.template.safety !== "SAFE";
    const report = buildSafetyReport(
      p.template,
      lines.map((l) => l.drug.brand_name),
    );
    const confirmedAt = flagged ? p.createdIso : null;
    const sampleCheckins = buildSampleCheckinsForPlan(p, idx);
    sampleCheckinsByCode.set(p.code, sampleCheckins);

    const merged = mergePrescriptionMeta(report, {
      doctor_id: p.doctor.id,
      doctor_name: p.doctor.full_name,
      doctor_specialty: p.doctor.specialty,
      doctor_license_number: p.doctor.license_number,
      valid_until_date: addDaysIso(p.dateStr, 5),
      follow_up_date: p.template.followUpDays
        ? addDaysIso(p.dateStr, p.template.followUpDays)
        : null,
      responsibility_confirmed: flagged,
      responsibility_confirmed_at: confirmedAt,
      dose_checkins: sampleCheckins,
    });

    return {
      clinic_id: clinic.id,
      patient_id: p.patient.id,
      code: p.code,
      diagnosis_note: p.template.diagnosis,
      status: "DISPENSED",
      safety_status: p.template.safety,
      override_reason: flagged ? (p.template.overrideReason ?? null) : null,
      safety_report: merged as unknown as Json,
      schedule_plan: [] as unknown as Json,
      counseling_note: p.template.alert
        ? `${COUNSELING_DEFAULT}\nLưu ý riêng: ${p.template.alert.advice}`
        : COUNSELING_DEFAULT,
      total_amount: Math.round(total),
      dispensed_at: p.createdIso,
      created_at: p.createdIso,
    };
  });

  const extendedRows: RxInsertRow[] = baseRows.map((row, idx) => {
    const p = planned[idx];
    const flagged = p.template.safety !== "SAFE";
    return {
      ...row,
      doctor_name: p.doctor.full_name,
      doctor_specialty: p.doctor.specialty,
      doctor_license_number: p.doctor.license_number,
      valid_until_date: addDaysIso(p.dateStr, 5),
      follow_up_date: p.template.followUpDays
        ? addDaysIso(p.dateStr, p.template.followUpDays)
        : null,
      responsibility_confirmed: flagged,
      responsibility_confirmed_at: flagged ? p.createdIso : null,
    };
  });

  let inserted = await db
    .from("prescriptions")
    .insert(extendedRows)
    .select("id, code");

  if (inserted.error && isMissingSchemaError(inserted.error)) {
    // Chưa chạy bản cập nhật cơ sở dữ liệu: ghi theo cấu trúc cũ
    inserted = await db.from("prescriptions").insert(baseRows).select("id, code");
  }
  if (inserted.error || !inserted.data) return 0;

  const idByCode = new Map(
    (inserted.data as Array<{ id: string; code: string }>).map((r) => [r.code, r.id]),
  );

  // 5. Dòng thuốc trong từng đơn
  const itemRows: Array<Record<string, unknown>> = [];
  planned.forEach((p, idx) => {
    const rxId = idByCode.get(p.code);
    if (!rxId) return;
    for (const l of itemSpecsByCode[idx]) {
      itemRows.push({
        prescription_id: rxId,
        drug_id: l.drug.id,
        quantity: l.quantity,
        dose_units_per_take: l.it.perTake,
        doses_per_day: l.it.perDay,
        days_supply: l.it.days,
        unit_price: Number(l.drug.unit_price),
        allocated_batches: [] as unknown as Json,
      });
    }
  });
  if (itemRows.length > 0) {
    await db.from("prescription_items").insert(itemRows);
  }

  // 6. Nhật ký uống thuốc mẫu (≈86% cữ đã uống) đồng bộ vào bảng prescription_dose_logs
  try {
    const logRows: Array<Record<string, unknown>> = [];
    for (const p of planned) {
      const rxId = idByCode.get(p.code);
      const map = sampleCheckinsByCode.get(p.code);
      if (!rxId || !map) continue;
      for (const [key, rec] of Object.entries(map)) {
        const sepIdx = key.lastIndexOf(":");
        if (sepIdx <= 0) continue;
        const dayStr = key.slice(0, sepIdx);
        const period = key.slice(sepIdx + 1);
        logRows.push({
          prescription_id: rxId,
          dose_date: dayStr,
          period,
          taken: rec.taken,
          taken_at: rec.taken_at,
          updated_at: rec.taken_at,
        });
      }
    }

    if (logRows.length > 0) {
      const shareRes = await db
        .from("prescriptions")
        .select("id, share_token")
        .in("id", Array.from(new Set(logRows.map((r) => r.prescription_id as string))));
      const tokenById = new Map(
        ((shareRes.data ?? []) as Array<{ id: string; share_token: string }>).map(
          (r) => [r.id, r.share_token],
        ),
      );
      const withToken = logRows
        .map((r) => ({ ...r, share_token: tokenById.get(r.prescription_id as string) }))
        .filter((r) => Boolean(r.share_token));
      const logRes = await db
        .from("prescription_dose_logs")
        .upsert(withToken, { onConflict: "prescription_id,dose_date,period" });
      void logRes;
    }
  } catch {
    // Bỏ qua nếu chưa có bảng nhật ký uống thuốc
  }

  // 7. Chỉ số tại nhà mẫu cho bệnh nhân mạn tính (chỉ nạp một lần)
  try {
    const minhPlanned = planned.find(
      (p) => p.template.patient === "MINH" && idByCode.has(p.code),
    );
    if (minhPlanned && resolved.minh) {
      const already = await loadPatientHomeVitals(db, resolved.minh.id, 1);
      if (already.length === 0) {
        await seedMinhVitals(db, {
          clinicId: clinic.id,
          patientId: resolved.minh.id,
          prescriptionId: idByCode.get(minhPlanned.code)!,
        });
      }
    }
  } catch {
    // Không ảnh hưởng dữ liệu chính
  }

  // 8. Ghi nhật ký đối soát cho lần nạp dữ liệu mẫu
  try {
    await appendAuditLog(
      clinic.id,
      userEmail,
      "DEMO_ACTIVITY_SEEDED",
      "clinics",
      clinic.id,
      { seeded_prescriptions: planned.length, window_days: 7 },
    );
  } catch {
    // Bỏ qua nếu chưa ghi được nhật ký
  }

  checkedDayByClinic.set(clinic.id, todayStr);
  return planned.length;
}

async function seedMinhVitals(
  db: SupabaseClient,
  ctx: { clinicId: string; patientId: string; prescriptionId: string },
): Promise<void> {
  const { data: rx } = await db
    .from("prescriptions")
    .select("share_token")
    .eq("id", ctx.prescriptionId)
    .maybeSingle<{ share_token: string }>();
  const shareToken = rx?.share_token ?? "";
  if (!shareToken) return;

  const readings: Array<{
    offset: number;
    minutes: number;
    kind: "BLOOD_PRESSURE" | "BLOOD_SUGAR";
    a: number;
    b?: number;
    note: string;
  }> = [
    { offset: 6, minutes: 450, kind: "BLOOD_PRESSURE", a: 138, b: 86, note: "Đo buổi sáng" },
    { offset: 5, minutes: 460, kind: "BLOOD_PRESSURE", a: 142, b: 88, note: "Đo buổi sáng" },
    { offset: 4, minutes: 440, kind: "BLOOD_SUGAR", a: 6.8, note: "Đo lúc đói" },
    { offset: 3, minutes: 455, kind: "BLOOD_PRESSURE", a: 146, b: 92, note: "Đau đầu nhẹ" },
    { offset: 3, minutes: 600, kind: "BLOOD_SUGAR", a: 11.2, note: "Sau bữa sáng 2 giờ" },
    { offset: 2, minutes: 445, kind: "BLOOD_PRESSURE", a: 132, b: 82, note: "Đo buổi sáng" },
    { offset: 1, minutes: 450, kind: "BLOOD_PRESSURE", a: 184, b: 112, note: "Chóng mặt, đã nghỉ và đo lại" },
    { offset: 1, minutes: 1170, kind: "BLOOD_PRESSURE", a: 158, b: 96, note: "Đo lại buổi tối" },
    { offset: 0, minutes: 465, kind: "BLOOD_PRESSURE", a: 136, b: 85, note: "Đo buổi sáng" },
  ];

  for (const r of readings) {
    const dateStr = vnDateStr(r.offset);
    if (r.offset === 0 && vnNow().getUTCHours() * 60 < r.minutes) continue;
    await persistHomeVital(
      db,
      {
        prescriptionId: ctx.prescriptionId,
        patientId: ctx.patientId,
        clinicId: ctx.clinicId,
        shareToken,
      },
      {
        kind: r.kind,
        systolic: r.kind === "BLOOD_PRESSURE" ? r.a : undefined,
        diastolic: r.kind === "BLOOD_PRESSURE" ? r.b : undefined,
        glucose_mmol: r.kind === "BLOOD_SUGAR" ? r.a : undefined,
        note: r.note,
        measuredAt: minutesToIso(dateStr, r.minutes),
      },
    );
  }
}

/**
 * Bảo đảm bệnh nhân mạn tính mẫu (Trần Văn Minh) có sẵn lịch sử chỉ số tại nhà
 * trong bảng `patient_home_vitals` (chạy đúng 1 lần nếu bảng tồn tại và đang rỗng).
 */
export async function ensureDemoHomeVitalsTable(
  db: SupabaseClient,
  clinicId: string,
): Promise<void> {
  if (vitalsCheckedClinics.has(clinicId)) return;

  const { count, error: countErr } = await db
    .from("patient_home_vitals")
    .select("id", { count: "exact", head: true })
    .eq("clinic_id", clinicId);

  if (countErr) {
    // Bảng chưa tồn tại hoặc chưa cấp quyền -> không khóa cứng, thử lại sau
    return;
  }

  vitalsCheckedClinics.add(clinicId);
  if ((count ?? 0) > 0) return;

  const { data: minhList } = await db
    .from("patients")
    .select("id")
    .eq("clinic_id", clinicId)
    .ilike("full_name", "Trần Văn Minh")
    .limit(1);

  const minhId = minhList?.[0]?.id as string | undefined;
  if (!minhId) return;

  const { data: rxList } = await db
    .from("prescriptions")
    .select("id")
    .eq("clinic_id", clinicId)
    .eq("patient_id", minhId)
    .order("created_at", { ascending: false })
    .limit(1);

  const rxId = rxList?.[0]?.id as string | undefined;
  if (!rxId) return;

  await seedMinhVitals(db, { clinicId, patientId: minhId, prescriptionId: rxId });
}
