import { z } from "zod";

export const prescriptionItemInputSchema = z.object({
  drug_id: z.uuid({ error: "Mã thuốc không hợp lệ" }),
  dose_units_per_take: z.coerce
    .number({ error: "Số đơn vị mỗi lần uống phải là số" })
    .positive("Số đơn vị mỗi lần uống phải lớn hơn 0")
    .max(20, "Số đơn vị mỗi lần uống tối đa là 20"),
  doses_per_day: z.coerce
    .number({ error: "Số lần uống/ngày phải là số nguyên" })
    .int("Số lần uống/ngày phải là số nguyên")
    .min(1, "Tối thiểu 1 lần/ngày")
    .max(4, "Tối đa 4 lần/ngày"),
  days_supply: z.coerce
    .number({ error: "Số ngày dùng phải là số nguyên" })
    .int("Số ngày dùng phải là số nguyên")
    .min(1, "Tối thiểu 1 ngày")
    .max(90, "Tối đa 90 ngày"),
});

export const evaluatePrescriptionSchema = z.object({
  patient_id: z.uuid({ error: "Vui lòng chọn bệnh nhân hợp lệ" }),
  items: z
    .array(prescriptionItemInputSchema)
    .min(1, "Vui lòng thêm ít nhất 1 thuốc vào đơn")
    .max(20, "Mỗi đơn tối đa 20 thuốc"),
});

export const createPrescriptionSchema = evaluatePrescriptionSchema.extend({
  diagnosis_note: z
    .string()
    .trim()
    .max(500, "Chẩn đoán tối đa 500 ký tự")
    .optional()
    .default(""),
  override_reason: z
    .string()
    .trim()
    .max(500, "Lý do vượt cảnh báo tối đa 500 ký tự")
    .optional()
    .default(""),
  generate_ai_counseling: z.boolean().optional().default(true),
});

export type PrescriptionItemInput = z.infer<typeof prescriptionItemInputSchema>;
export type EvaluatePrescriptionInput = z.infer<typeof evaluatePrescriptionSchema>;
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;