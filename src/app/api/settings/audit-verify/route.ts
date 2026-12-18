import { NextResponse } from "next/server";

import { getClinicSessionContext } from "@/lib/db-server";
import {
  AUDIT_GENESIS_HASH,
  computeAuditRecordHash,
} from "@/lib/security/crypto";
import type { AuditLog } from "@/lib/types";

export async function GET() {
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

  const { data, error } = await ctx.db
    .from("audit_logs")
    .select(
      "id, clinic_id, actor_label, action, entity_type, entity_id, payload, prev_hash, record_hash, created_at",
    )
    .eq("clinic_id", ctx.clinic.id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    return NextResponse.json(
      { error: `Không thể đọc chuỗi nhật ký kiểm toán: ${error.message}` },
      { status: 500 },
    );
  }

  const logs = (data ?? []) as AuditLog[];
  let valid = true;
  let brokenIndex: number | null = null;
  let brokenId: string | null = null;
  let brokenReason: string | null = null;

  let expectedPrevHash = AUDIT_GENESIS_HASH;
  for (let i = 0; i < logs.length; i++) {
    const row = logs[i];
    const normalizedIso = new Date(row.created_at).toISOString();
    const recomputed = computeAuditRecordHash(
      row.prev_hash,
      row.payload,
      normalizedIso,
    );

    if (row.prev_hash !== expectedPrevHash) {
      valid = false;
      brokenIndex = i;
      brokenId = row.id;
      brokenReason = "Đứt gãy mắt xích prev_hash giữa hai bản ghi liên tiếp.";
      break;
    }

    if (row.record_hash !== recomputed) {
      valid = false;
      brokenIndex = i;
      brokenId = row.id;
      brokenReason =
        "record_hash không khớp khi tính lại SHA-256 (dữ liệu có dấu hiệu bị chỉnh sửa).";
      break;
    }

    expectedPrevHash = row.record_hash;
  }

  return NextResponse.json({
    valid,
    totalChecked: logs.length,
    brokenIndex,
    brokenId,
    brokenReason,
    latestHash: logs.length > 0 ? logs[logs.length - 1].record_hash : AUDIT_GENESIS_HASH,
    logs: [...logs].reverse().slice(0, 30),
  });
}