import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicLegalProfile } from "@/lib/clinic-legal";
import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";
import type { InventoryBatch } from "@/lib/types";

const deductSchema = z.object({
  batch_id: z.uuid({ error: "Mã lô thuốc không hợp lệ" }),
  qty: z.coerce
    .number({ error: "Số lượng xuất phải là số" })
    .int("Số lượng xuất phải là số nguyên")
    .min(1, "Số lượng xuất tối thiểu là 1")
    .max(1000, "Số lượng xuất lẻ tối đa 1.000 đơn vị"),
});

export async function POST(request: Request) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập lại." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError }, { status: 503 });
  }

  // Khóa cứng xuất kho nếu phòng khám chưa xác minh giấy phép
  const legalProfile = await getClinicLegalProfile(ctx.db, ctx.clinic.id);
  if (legalProfile.verification_status !== "VERIFIED") {
    return NextResponse.json(
      {
        error:
          "Cơ sở đang chờ xác minh giấy phép hoạt động. Vui lòng hoàn tất xác minh tại trang Hồ sơ pháp lý & Bác sĩ trước khi xuất kho.",
      },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 },
    );
  }

  const parsed = deductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu xuất kho chưa hợp lệ." },
      { status: 400 },
    );
  }

  const { batch_id, qty } = parsed.data;
  const { error: rpcError } = await ctx.db.rpc("atomic_deduct_batch_unit", {
    p_batch_id: batch_id,
    p_clinic_id: ctx.clinic.id,
    p_qty: qty,
  });

  if (rpcError) {
    const msg = rpcError.message.toUpperCase();
    if (msg.includes("EXPIRED")) {
      return NextResponse.json(
        { error: "Lô thuốc đã hết hạn nên bị khóa, không thể xuất kho." },
        { status: 409 },
      );
    }
    if (msg.includes("OUT_OF_STOCK") || msg.includes("INSUFFICIENT")) {
      return NextResponse.json(
        { error: "Số lượng tồn trong lô không đủ để xuất." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: `Không thể xuất kho lô thuốc: ${rpcError.message}` },
      { status: 409 },
    );
  }

  const { data: updatedBatch } = await ctx.db
    .from("inventory_batches")
    .select(
      "id, clinic_id, drug_id, batch_number, expiry_date, quantity_initial, quantity_remaining, cost_price, created_at, updated_at",
    )
    .eq("id", batch_id)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<InventoryBatch>();

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "BATCH_DEDUCTED",
      "inventory_batches",
      batch_id,
      {
        batch_number: updatedBatch?.batch_number ?? "",
        quantity_deducted: qty,
        quantity_remaining: updatedBatch?.quantity_remaining ?? null,
      },
    );
  } catch {
    // Bỏ qua nếu không ghi được lịch sử
  }

  return NextResponse.json({
    data: updatedBatch,
  });
}
