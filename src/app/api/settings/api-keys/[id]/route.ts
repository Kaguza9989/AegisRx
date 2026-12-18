import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";
import { API_KEY_PUBLIC_COLUMNS, type ApiKey } from "@/lib/types";

const uuidSchema = z.uuid();

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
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

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Mã API key không hợp lệ." }, { status: 400 });
  }

  const { data: revoked, error } = await ctx.db
    .from("api_keys")
    .update({ is_active: false })
    .eq("id", id)
    .eq("clinic_id", ctx.clinic.id)
    .select(API_KEY_PUBLIC_COLUMNS)
    .maybeSingle<ApiKey>();

  if (error) {
    return NextResponse.json(
      { error: `Không thể thu hồi API key: ${error.message}` },
      { status: 500 },
    );
  }
  if (!revoked) {
    return NextResponse.json(
      { error: "Không tìm thấy API key thuộc cơ sở hiện tại." },
      { status: 404 },
    );
  }

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "API_KEY_REVOKED",
      "api_keys",
      revoked.id,
      { name: revoked.name, key_prefix: revoked.key_prefix },
    );
  } catch {
    // ignore
  }

  return NextResponse.json({ apiKey: revoked });
}