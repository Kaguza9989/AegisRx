import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";
import type { InventoryBatch } from "@/lib/types";

const stressTestSchema = z.object({
  batch_id: z.uuid({ error: "Vui lòng chọn một lô thuốc hợp lệ" }),
  concurrency: z.coerce
    .number()
    .int()
    .min(2, "Số luồng đồng thời tối thiểu là 2")
    .max(20, "Số luồng đồng thời tối đa là 20")
    .default(10),
});

interface DeductRpcResult {
  success?: boolean;
  reason?: string;
  remaining?: number;
}

export async function POST(request: Request) {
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

  const parsed = stressTestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Tham số stress test không hợp lệ." },
      { status: 400 },
    );
  }

  const { batch_id, concurrency } = parsed.data;
  const { todayStr } = getVietnamTodayInfo();

  const { data: batchBefore, error: fetchErr } = await ctx.db
    .from("inventory_batches")
    .select(
      "id, clinic_id, drug_id, batch_number, expiry_date, quantity_initial, quantity_remaining, cost_price, created_at, updated_at",
    )
    .eq("id", batch_id)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<InventoryBatch>();

  if (fetchErr || !batchBefore) {
    return NextResponse.json(
      { error: "Không tìm thấy lô thuốc thuộc cơ sở hiện tại." },
      { status: 404 },
    );
  }

  const initialRemaining = Number(batchBefore.quantity_remaining);
  const started = Date.now();

  const tasks = Array.from({ length: concurrency }, () =>
    ctx.db.rpc("atomic_deduct_batch_unit", {
      p_batch_id: batch_id,
      p_clinic_id: ctx.clinic.id,
      p_qty: 1,
    }),
  );

  const results = await Promise.all(tasks);
  const durationMs = Date.now() - started;

  let succeeded = 0;
  let rejectedOutOfStock = 0;
  let rejectedExpired = 0;
  let rpcErrors = 0;

  for (const r of results) {
    if (r.error) {
      rpcErrors++;
      continue;
    }
    const payload = (r.data ?? {}) as DeductRpcResult;
    if (payload.success) {
      succeeded++;
    } else if (payload.reason === "OUT_OF_STOCK") {
      rejectedOutOfStock++;
    } else if (payload.reason === "BATCH_EXPIRED") {
      rejectedExpired++;
    } else {
      rpcErrors++;
    }
  }

  const { data: batchAfter } = await ctx.db
    .from("inventory_batches")
    .select("quantity_remaining")
    .eq("id", batch_id)
    .single<{ quantity_remaining: number }>();

  const finalRemaining = Number(batchAfter?.quantity_remaining ?? 0);
  const isExpiredBatch = batchBefore.expiry_date <= todayStr;
  const expectedSuccess = isExpiredBatch
    ? 0
    : Math.min(initialRemaining, concurrency);
  const passedAtomicInvariant =
    finalRemaining >= 0 &&
    finalRemaining === initialRemaining - succeeded &&
    succeeded === expectedSuccess;

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "FEFO_STRESS_TEST_EXECUTED",
      "inventory_batches",
      batch_id,
      {
        batch_number: batchBefore.batch_number,
        concurrency,
        initial_remaining: initialRemaining,
        succeeded,
        rejected_out_of_stock: rejectedOutOfStock,
        rejected_expired: rejectedExpired,
        final_remaining: finalRemaining,
        passed_atomic_invariant: passedAtomicInvariant,
        duration_ms: durationMs,
      },
    );
  } catch {
    // ignore
  }

  return NextResponse.json({
    batch_id,
    batch_number: batchBefore.batch_number,
    expiry_date: batchBefore.expiry_date,
    concurrency,
    initial_remaining: initialRemaining,
    succeeded,
    rejected_out_of_stock: rejectedOutOfStock,
    rejected_expired: rejectedExpired,
    rpc_errors: rpcErrors,
    final_remaining: finalRemaining,
    negative_stock_occurred: finalRemaining < 0,
    passed_atomic_invariant: passedAtomicInvariant,
    duration_ms: durationMs,
  });
}