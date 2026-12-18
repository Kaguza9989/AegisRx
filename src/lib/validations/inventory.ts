import { z } from "zod";

export const createBatchSchema = z.object({
  drug_id: z.uuid({ error: "Vui lòng chọn thuốc hợp lệ từ danh mục" }),
  batch_number: z
    .string()
    .trim()
    .min(2, "Mã lô phải có ít nhất 2 ký tự")
    .max(64, "Mã lô tối đa 64 ký tự")
    .regex(
      /^[A-Za-z0-9._-]+$/,
      "Mã lô chỉ gồm chữ không dấu, số và ký tự '-', '_', '.'",
    )
    .transform((v) => v.toUpperCase()),
  expiry_date: z
    .string()
    .trim()
    .regex(
      /^\d{4}-\d{2}-\d{2}$/,
      "Vui lòng chọn hạn sử dụng hợp lệ (YYYY-MM-DD)",
    )
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), {
      message: "Hạn sử dụng không hợp lệ",
    }),
  quantity: z.coerce
    .number({ error: "Số lượng nhập phải là số" })
    .int("Số lượng nhập phải là số nguyên")
    .min(1, "Số lượng nhập tối thiểu là 1")
    .max(1_000_000, "Số lượng nhập tối đa 1.000.000"),
  cost_price: z.coerce
    .number({ error: "Giá nhập phải là số" })
    .min(0, "Giá nhập không được âm")
    .max(1_000_000_000, "Giá nhập vượt ngưỡng cho phép"),
});

export type CreateBatchInput = z.infer<typeof createBatchSchema>;
