import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext } from "@/lib/db-server";
import {
  mergePrescriptionMeta,
  sanitizeSafetyReportForClient,
  type RestoredBatchRecord,
} from "@/lib/prescription-meta";
import { cancelReminderSchedulesForPrescription } from "@/lib/reminders/schedule-store";
import { isMissingSchemaError } from "@/lib/schema-compat";
import { appendAuditLog } from "@/lib/security/crypto";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type InventoryBatch,
  type Json,
  type Prescription,
  type PrescriptionItem,
} from "@/lib/types";
import { cancelPrescriptionSchema } from "@/lib/validations/prescription";

const idSchema = z.uuid({ error: "Mã đơn thuốc không hợp lệ" });

interface RawAllocationEntry {
  batch_id?: string;
  batch_number?: string;
  quantity_taken?: number;
  quantity?: number;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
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

  const { id } = await context.params;
  const idParsed = idSchema.safeParse(id);
  if (!idParsed.success) {
    return NextResponse.json(
      { error: "Mã đơn thuốc không hợp lệ." },
      { status: 400 },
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

  const parsed = cancelPrescriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Vui lòng nhập lý do hủy đơn.",
      },
      { status: 400 },
    );
  }

  const { data: prescription, error: rxError } = await ctx.db
    .from("prescriptions")
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .eq("id", idParsed.data)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<Prescription>();

  if (rxError || !prescription) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn thuốc thuộc phòng khám." },
      { status: 404 },
    );
  }

  if (prescription.status === "CANCELLED") {
    return NextResponse.json(
      { error: "Đơn thuốc này đã được hủy trước đó." },
      { status: 409 },
    );
  }

  // Ưu tiên gọi RPC PostgreSQL nguyên tử (khóa hàng FOR UPDATE, hoàn kho + hủy đơn trong 1 giao dịch)
  const { data: rpcCancelData, error: rpcCancelError } = await ctx.db.rpc(
    "cancel_prescription_restore_stock",
    {
      p_prescription_id: prescription.id,
      p_clinic_id: ctx.clinic.id,
      p_cancel_reason: parsed.data.cancel_reason,
      p_cancelled_by: ctx.userEmail,
    },
  );

  if (!rpcCancelError && rpcCancelData && typeof rpcCancelData === "object") {
    const rpcObj = rpcCancelData as {
      cancelled_at?: string;
      restored_batches?: RestoredBatchRecord[];
    };
    const restoredFromRpc = Array.isArray(rpcObj.restored_batches)
      ? rpcObj.restored_batches
      : [];
    const cancelledAtRpc = rpcObj.cancelled_at ?? new Date().toISOString();

    // Tự động hủy toàn bộ lịch nhắc & vô hiệu hóa Web Push cho đơn đã hủy
    try {
      await cancelReminderSchedulesForPrescription(ctx.db, prescription.id);
    } catch {
      // Không chặn kết quả hủy đơn
    }

    const { data: updatedFromRpc } = await ctx.db
      .from("prescriptions")
      .select(PRESCRIPTION_PUBLIC_COLUMNS)
      .eq("id", prescription.id)
      .eq("clinic_id", ctx.clinic.id)
      .single<Prescription>();

    try {
      await appendAuditLog(
        ctx.clinic.id,
        ctx.userEmail,
        "PRESCRIPTION_CANCELLED",
        "prescriptions",
        prescription.id,
        {
          code: prescription.code,
          cancel_reason: parsed.data.cancel_reason,
          cancelled_at: cancelledAtRpc,
          restored_batches: restoredFromRpc as unknown as Json,
        },
      );
    } catch {
      // Bỏ qua nếu không ghi được lịch sử
    }

    return NextResponse.json({
      prescription: updatedFromRpc
        ? {
            ...updatedFromRpc,
            safety_report: sanitizeSafetyReportForClient(
              updatedFromRpc.safety_report,
            ),
          }
        : ({
            ...prescription,
            status: "CANCELLED",
            safety_report: sanitizeSafetyReportForClient(
              prescription.safety_report,
            ),
          } as Prescription),
      restored_batches: restoredFromRpc,
    });
  }

  if (rpcCancelError && !isMissingSchemaError(rpcCancelError)) {
    const rawMsg = rpcCancelError.message ?? "";
    if (rawMsg.includes("ALREADY_CANCELLED")) {
      return NextResponse.json(
        { error: "Đơn thuốc này đã được hủy trước đó." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: `Không thể hủy đơn thuốc: ${rawMsg}` },
      { status: 500 },
    );
  }

  const { data: itemsData } = await ctx.db
    .from("prescription_items")
    .select(
      "id, prescription_id, drug_id, quantity, dose_units_per_take, doses_per_day, days_supply, unit_price, allocated_batches",
    )
    .eq("prescription_id", prescription.id);

  const items = (itemsData ?? []) as PrescriptionItem[];
  const restoredBatches: RestoredBatchRecord[] = [];

  // Cộng trả lại tồn kho vào đúng các lô đã trừ (không bao giờ vượt số lượng nhập ban đầu)
  if (prescription.status === "DISPENSED") {
    for (const item of items) {
      const allocs = Array.isArray(item.allocated_batches)
        ? (item.allocated_batches as unknown as RawAllocationEntry[])
        : [];
      for (const alloc of allocs) {
        const batchId = alloc.batch_id;
        const takeQty = Number(alloc.quantity_taken ?? alloc.quantity ?? 0);
        if (!batchId || takeQty <= 0) continue;

        const { data: batch } = await ctx.db
          .from("inventory_batches")
          .select("id, batch_number, quantity_initial, quantity_remaining")
          .eq("id", batchId)
          .eq("clinic_id", ctx.clinic.id)
          .maybeSingle<
            Pick<
              InventoryBatch,
              "id" | "batch_number" | "quantity_initial" | "quantity_remaining"
            >
          >();

        if (!batch) continue;
        const nextRemaining = Math.min(
          Number(batch.quantity_initial),
          Number(batch.quantity_remaining) + takeQty,
        );
        const actuallyRestored = nextRemaining - Number(batch.quantity_remaining);

        await ctx.db
          .from("inventory_batches")
          .update({
            quantity_remaining: nextRemaining,
            updated_at: new Date().toISOString(),
          })
          .eq("id", batch.id)
          .eq("clinic_id", ctx.clinic.id);

        restoredBatches.push({
          batch_id: batch.id,
          batch_number: batch.batch_number,
          restored_quantity: actuallyRestored,
        });
      }
    }
  }

  const cancelledAt = new Date().toISOString();
  const nextSafetyReport = mergePrescriptionMeta(prescription.safety_report, {
    cancelled_at: cancelledAt,
    cancel_reason: parsed.data.cancel_reason,
    cancelled_by: ctx.userEmail,
    restored_batches: restoredBatches,
  });

  // Đổi trạng thái thành CANCELLED (KHÔNG xóa bản ghi)
  const { data: updatedPrescription, error: updateErr } = await ctx.db
    .from("prescriptions")
    .update({
      status: "CANCELLED",
      safety_report: nextSafetyReport as unknown as Json,
    })
    .eq("id", prescription.id)
    .eq("clinic_id", ctx.clinic.id)
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .single<Prescription>();

  if (updateErr || !updatedPrescription) {
    return NextResponse.json(
      { error: "Không thể cập nhật trạng thái hủy đơn." },
      { status: 500 },
    );
  }

  // Đồng bộ cơ hội sang các cột hủy đơn & hoàn kho mới (bỏ qua nếu chưa chạy update_schema.sql)
  try {
    const { error: syncErr } = await ctx.db
      .from("prescriptions")
      .update({
        cancelled_at: cancelledAt,
        cancel_reason: parsed.data.cancel_reason,
        cancelled_by: ctx.userEmail,
        restored_batches: restoredBatches as unknown as Json,
      })
      .eq("id", prescription.id)
      .eq("clinic_id", ctx.clinic.id);
    if (syncErr && !isMissingSchemaError(syncErr)) {
      void syncErr;
    }
  } catch {
    // Bỏ qua lỗi đồng bộ phụ
  }

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "PRESCRIPTION_CANCELLED",
      "prescriptions",
      prescription.id,
      {
        code: prescription.code,
        cancel_reason: parsed.data.cancel_reason,
        cancelled_at: cancelledAt,
        restored_batches: restoredBatches as unknown as Json,
      },
    );
  } catch {
    // Bỏ qua nếu không ghi được lịch sử
  }

  // Tự động hủy toàn bộ lịch nhắc & vô hiệu hóa Web Push (luồng dự phòng)
  try {
    await cancelReminderSchedulesForPrescription(ctx.db, prescription.id);
  } catch {
    // ignore
  }

  return NextResponse.json({
    prescription: {
      ...updatedPrescription,
      safety_report: sanitizeSafetyReportForClient(
        updatedPrescription.safety_report,
      ),
    },
    restored_batches: restoredBatches,
  });
}
