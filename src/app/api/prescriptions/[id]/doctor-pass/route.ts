import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog, hashSha256 } from "@/lib/security/crypto";

const uuidSchema = z.uuid();

export async function POST(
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
    return NextResponse.json({ error: "Mã đơn thuốc không hợp lệ." }, { status: 400 });
  }

  const { data: presc, error: fetchErr } = await ctx.db
    .from("prescriptions")
    .select("id, clinic_id, code, share_token")
    .eq("id", id)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<{
      id: string;
      clinic_id: string;
      code: string;
      share_token: string;
    }>();

  if (fetchErr || !presc) {
    return NextResponse.json(
      { error: "Không tìm thấy đơn thuốc thuộc cơ sở hiện tại." },
      { status: 404 },
    );
  }

  const pin = String(randomInt(1000, 10000));
  const pinHash = hashSha256(`${presc.share_token}:${pin}`);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const { error: updateErr } = await ctx.db
    .from("prescriptions")
    .update({
      doctor_pass_pin_hash: pinHash,
      doctor_pass_expires_at: expiresAt,
    })
    .eq("id", presc.id)
    .eq("clinic_id", ctx.clinic.id);

  if (updateErr) {
    return NextResponse.json(
      { error: `Không thể cấp mã Doctor Pass: ${updateErr.message}` },
      { status: 500 },
    );
  }

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "DOCTOR_PASS_ISSUED",
      "prescriptions",
      presc.id,
      {
        code: presc.code,
        expires_at: expiresAt,
      },
    );
  } catch {
    // Bỏ qua nếu audit lỗi tạm
  }

  return NextResponse.json({
    pin,
    expires_at: expiresAt,
    share_token: presc.share_token,
    doctor_pass_path: `/doctor-pass/${presc.share_token}`,
  });
}