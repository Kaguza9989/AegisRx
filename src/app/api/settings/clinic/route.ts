import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";
import type { Clinic } from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";

const updateClinicSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Tên cơ sở phải từ 2 ký tự trở lên")
    .max(120, "Tên cơ sở tối đa 120 ký tự"),
  address: z.string().trim().max(240, "Địa chỉ tối đa 240 ký tự").default(""),
  phone: z.string().trim().max(30, "Số điện thoại tối đa 30 ký tự").default(""),
  bank_bin: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Mã BIN ngân hàng VietQR phải gồm đúng 6 chữ số"),
  bank_account: z
    .string()
    .trim()
    .min(4, "Số tài khoản tối thiểu 4 ký tự")
    .max(32, "Số tài khoản tối đa 32 ký tự"),
  bank_account_name: z
    .string()
    .trim()
    .min(2, "Tên chủ tài khoản tối thiểu 2 ký tự")
    .max(120, "Tên chủ tài khoản tối đa 120 ký tự"),
});

export async function PATCH(request: Request) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không đúng định dạng JSON." },
      { status: 400 },
    );
  }

  const parsed = updateClinicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Thông tin cơ sở y tế chưa hợp lệ.",
        fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
      },
      { status: 400 },
    );
  }

  const { data: updated, error } = await ctx.db
    .from("clinics")
    .update({
      name: parsed.data.name,
      address: parsed.data.address,
      phone: parsed.data.phone,
      bank_bin: parsed.data.bank_bin,
      bank_account: parsed.data.bank_account,
      bank_account_name: parsed.data.bank_account_name.toUpperCase(),
    })
    .eq("id", ctx.clinic.id)
    .select(
      "id, owner_id, name, address, phone, bank_bin, bank_account, bank_account_name, created_at, updated_at",
    )
    .single<Clinic>();

  if (error || !updated) {
    return NextResponse.json(
      { error: `Không thể cập nhật cơ sở: ${error?.message ?? "lỗi không xác định"}` },
      { status: 500 },
    );
  }

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "CLINIC_UPDATED",
      "clinics",
      updated.id,
      {
        name: updated.name,
        bank_bin: updated.bank_bin,
        bank_account: updated.bank_account,
      },
    );
  } catch {
    // ignore
  }

  return NextResponse.json({ clinic: updated });
}