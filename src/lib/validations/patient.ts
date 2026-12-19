import { z } from "zod";

const birthYearSchema = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
  z
    .number({ error: "Năm sinh phải là số" })
    .int("Năm sinh phải là số nguyên")
    .min(1900, "Năm sinh không nhỏ hơn 1900")
    .max(2030, "Năm sinh không hợp lệ")
    .nullable(),
);

const weightKgSchema = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
  z
    .number({ error: "Cân nặng phải là số" })
    .gt(0, "Cân nặng phải lớn hơn 0 kg")
    .max(300, "Cân nặng tối đa 300 kg")
    .nullable(),
);

const phoneSchema = z.preprocess(
  (v) => {
    if (v === null || v === undefined) return "";
    if (typeof v === "string") return v.trim();
    return v;
  },
  z
    .string()
    .refine(
      (s) => s === "" || /^[0-9+\s.-]{8,16}$/.test(s),
      "Số điện thoại không hợp lệ (8–16 ký tự số)",
    ),
);

const notesSchema = z.preprocess(
  (v) => {
    if (v === null || v === undefined) return "";
    if (typeof v === "string") return v.trim();
    return v;
  },
  z.string().max(2500, "Ghi chú tối đa 2500 ký tự"),
);

export const specialProfileSchema = z.object({
  guardianPhone: phoneSchema.optional().default(""),
  isPregnant: z.boolean().optional().default(false),
  isBreastfeeding: z.boolean().optional().default(false),
  hasLiverDisease: z.boolean().optional().default(false),
  hasKidneyDisease: z.boolean().optional().default(false),
  chronicConditions: z.array(z.string().trim().min(1).max(60)).optional().default([]),
});

export const createPatientSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Họ và tên bệnh nhân phải có ít nhất 2 ký tự")
    .max(120, "Họ và tên tối đa 120 ký tự"),
  birth_year: birthYearSchema,
  weight_kg: weightKgSchema,
  phone: phoneSchema.optional().default(""),
  allergies: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Mã hoạt chất không được để trống")
        .max(64, "Mã hoạt chất tối đa 64 ký tự")
        .transform((s) => s.toUpperCase()),
    )
    .max(50, "Tối đa 50 hoạt chất dị ứng")
    .default([])
    .transform((arr) => Array.from(new Set(arr))),
  notes: notesSchema.optional().default(""),
  special_profile: specialProfileSchema.optional(),
});

export const updatePatientSchema = createPatientSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "Không có dữ liệu cần cập nhật",
  });

export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
