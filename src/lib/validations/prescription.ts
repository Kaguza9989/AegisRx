import { z } from "zod";

export const prescriptionItemSchema = z.object({
  drug_id: z.uuid({ error: "Mã thuốc không hợp lệ" }),
  dose_units_per_take: z.coerce
    .number({ error: "Số lượng mỗi lần phải là số" })
    .gt(0, "Số lượng mỗi lần phải lớn hơn 0")
    .max(20, "Tối đa 20 đơn vị/lần"),
  doses_per_day: z.coerce
    .number({ error: "Số lần/ngày phải là số" })
    .int("Số lần/ngày phải là số nguyên")
    .min(1, "Tối thiểu 1 lần/ngày")
    .max(4, "Tối đa 4 lần/ngày"),
  days_supply: z.coerce
    .number({ error: "Số ngày dùng phải là số" })
    .int("Số ngày dùng phải là số nguyên")
    .min(1, "Tối thiểu 1 ngày")
    .max(90, "Tối đa 90 ngày"),
});

export const evaluatePrescriptionSchema = z.object({
  patient_id: z.uuid({ error: "Vui lòng chọn bệnh nhân hợp lệ" }),
  items: z
    .array(prescriptionItemSchema)
    .min(1, "Vui lòng thêm ít nhất 1 loại thuốc vào đơn")
    .max(20, "Tối đa 20 loại thuốc trên một đơn"),
});

export const createPrescriptionSchema = evaluatePrescriptionSchema.extend({
  doctor_id: z.string().trim().min(1, "Vui lòng chọn bác sĩ kê đơn").max(80),
  diagnosis_note: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập chẩn đoán bệnh (tối thiểu 3 ký tự)")
    .max(500, "Chẩn đoán tối đa 500 ký tự"),
  valid_until_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Hạn giá trị đơn chưa đúng định dạng ngày")
    .optional(),
  follow_up_date: z
    .preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : v ?? null),
      z
        .string()
        .trim()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày hẹn tái khám chưa đúng định dạng")
        .nullable(),
    )
    .optional()
    .default(null),
  override_reason: z.string().trim().max(500).optional().default(""),
  responsibility_confirmed: z.boolean().optional().default(false),
  generate_ai_counseling: z.boolean().optional().default(true),
});

export const cancelPrescriptionSchema = z.object({
  cancel_reason: z
    .string()
    .trim()
    .min(5, "Vui lòng nhập lý do hủy đơn (tối thiểu 5 ký tự)")
    .max(400, "Lý do hủy tối đa 400 ký tự"),
});

export type PrescriptionItemInput = z.infer<typeof prescriptionItemSchema>;
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;
