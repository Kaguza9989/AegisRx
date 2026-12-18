import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";
import type { Patient } from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";
import { updatePatientSchema } from "@/lib/validations/patient";

const PATIENT_COLUMNS =
  "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at";

const idParamSchema = z.uuid({ error: "Mã hồ sơ bệnh nhân không hợp lệ" });

export async function PATCH(
  request: Request,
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
  const idParsed = idParamSchema.safeParse(id);
  if (!idParsed.success) {
    return NextResponse.json(
      { error: "Mã hồ sơ bệnh nhân không đúng định dạng UUID." },
      { status: 400 },
    );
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

  const parsed = updatePatientSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Dữ liệu cập nhật bệnh nhân chưa hợp lệ.",
        fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
      },
      { status: 400 },
    );
  }

  // Kiểm tra quyền sở hữu clinic_id trước khi cập nhật
  const { data: existing, error: fetchError } = await ctx.db
    .from("patients")
    .select("id, clinic_id")
    .eq("id", idParsed.data)
    .maybeSingle<{ id: string; clinic_id: string }>();

  if (fetchError) {
    return NextResponse.json(
      { error: `Không thể kiểm tra hồ sơ bệnh nhân: ${fetchError.message}` },
      { status: 500 },
    );
  }

  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ bệnh nhân." },
      { status: 404 },
    );
  }

  if (existing.clinic_id !== ctx.clinic.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền chỉnh sửa hồ sơ bệnh nhân của cơ sở khác." },
      { status: 403 },
    );
  }

  const { data: updated, error: updateError } = await ctx.db
    .from("patients")
    .update(parsed.data)
    .eq("id", idParsed.data)
    .eq("clinic_id", ctx.clinic.id)
    .select(PATIENT_COLUMNS)
    .single<Patient>();

  if (updateError || !updated) {
    return NextResponse.json(
      {
        error: `Không thể cập nhật hồ sơ bệnh nhân: ${updateError?.message ?? "lỗi không xác định"}`,
      },
      { status: 500 },
    );
  }

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "PATIENT_UPDATED",
      "patients",
      updated.id,
      {
        full_name: updated.full_name,
        birth_year: updated.birth_year,
        weight_kg: updated.weight_kg,
        allergies: updated.allergies,
        updated_fields: Object.keys(parsed.data),
      },
    );
  } catch {
    // Bỏ qua nếu bảng audit_logs chưa cấp quyền cho service_role
  }

  return NextResponse.json({ data: updated });
}
