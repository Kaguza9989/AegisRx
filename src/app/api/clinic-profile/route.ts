import { NextResponse } from "next/server";
import { z } from "zod";

import {
  getClinicLegalProfile,
  saveClinicLegalProfile,
} from "@/lib/clinic-legal";
import { getClinicSessionContext } from "@/lib/db-server";
import { isMissingSchemaError } from "@/lib/schema-compat";
import { appendAuditLog } from "@/lib/security/crypto";
import type { Clinic } from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";

const doctorSchema = z.object({
  id: z.string().trim().min(1).max(64),
  full_name: z.string().trim().min(2, "Vui lòng nhập họ tên bác sĩ").max(120),
  specialty: z.string().trim().min(2, "Vui lòng nhập chuyên khoa").max(120),
  license_number: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập số giấy phép hành nghề")
    .max(80),
  is_active: z.boolean().default(true),
});

const patchClinicProfileSchema = z.object({
  name: z.string().trim().min(2, "Tên phòng khám tối thiểu 2 ký tự").max(160),
  address: z.string().trim().max(300).default(""),
  phone: z.string().trim().max(30).default(""),
  verification_status: z.enum(["VERIFIED", "PENDING"]),
  operating_license_number: z.string().trim().min(3).max(80),
  facility_code: z.string().trim().min(2).max(40),
  gpp_certificate_number: z.string().trim().max(80).default(""),
  pharmacist_certificate_number: z.string().trim().max(80).default(""),
  issuing_authority: z.string().trim().max(160).default("Sở Y tế TP. Hồ Chí Minh"),
  license_image_data_url: z.string().max(3_200_000).default(""),
  doctors: z.array(doctorSchema).min(1, "Cần ít nhất 1 bác sĩ phụ trách").max(50),
  is_verification_toggle: z.boolean().optional().default(false),
});

const CLINIC_COLUMNS =
  "id, owner_id, name, address, phone, bank_bin, bank_account, bank_account_name, created_at, updated_at";

export async function GET() {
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

  const legalProfile = await getClinicLegalProfile(ctx.db, ctx.clinic.id);
  return NextResponse.json({ clinic: ctx.clinic, legalProfile });
}

export async function PATCH(request: Request) {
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 },
    );
  }

  const parsed = patchClinicProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Vui lòng kiểm tra lại thông tin hồ sơ pháp lý.",
        fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
      },
      { status: 400 },
    );
  }

  const d = parsed.data;

  const { data: updatedClinic, error: clinicError } = await ctx.db
    .from("clinics")
    .update({
      name: d.name,
      address: d.address,
      phone: d.phone,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ctx.clinic.id)
    .select(CLINIC_COLUMNS)
    .single<Clinic>();

  if (clinicError || !updatedClinic) {
    return NextResponse.json(
      {
        error: `Không thể lưu thông tin phòng khám: ${clinicError?.message ?? "lỗi không xác định"}`,
      },
      { status: 500 },
    );
  }

  const legalProfile = {
    verification_status: d.verification_status,
    operating_license_number: d.operating_license_number,
    facility_code: d.facility_code,
    gpp_certificate_number: d.gpp_certificate_number,
    pharmacist_certificate_number: d.pharmacist_certificate_number,
    issuing_authority: d.issuing_authority,
    license_image_data_url: d.license_image_data_url,
    doctors: d.doctors,
  };

  // Đồng bộ cơ hội sang các cột pháp lý mới và bảng clinic_doctors (an toàn nếu chưa chạy update_schema.sql)
  try {
    const { error: legalColErr } = await ctx.db
      .from("clinics")
      .update({
        verification_status: d.verification_status,
        operating_license_number: d.operating_license_number,
        facility_code: d.facility_code,
        gpp_certificate_number: d.gpp_certificate_number,
        pharmacist_certificate_number: d.pharmacist_certificate_number,
        issuing_authority: d.issuing_authority,
        license_image_data_url: d.license_image_data_url,
      })
      .eq("id", ctx.clinic.id);
    if (legalColErr && !isMissingSchemaError(legalColErr)) {
      void legalColErr;
    }

    const nowIso = new Date().toISOString();
    const { error: doctorSyncErr } = await ctx.db
      .from("clinic_doctors")
      .upsert(
        d.doctors.map((doc) => ({
          clinic_id: ctx.clinic.id,
          full_name: doc.full_name,
          specialty: doc.specialty,
          license_number: doc.license_number,
          is_active: doc.is_active,
          updated_at: nowIso,
        })),
        { onConflict: "clinic_id,license_number" },
      );
    if (doctorSyncErr && !isMissingSchemaError(doctorSyncErr)) {
      void doctorSyncErr;
    }
  } catch {
    // Bỏ qua lỗi đồng bộ phụ
  }

  try {
    await saveClinicLegalProfile(
      ctx.clinic.id,
      ctx.userEmail,
      legalProfile,
      d.is_verification_toggle
        ? "CLINIC_VERIFICATION_TOGGLED"
        : "CLINIC_LEGAL_UPDATED",
    );
  } catch (err) {
    // Dự phòng nếu audit_logs lỗi vẫn ghi chú lại
    try {
      await appendAuditLog(
        ctx.clinic.id,
        ctx.userEmail,
        "CLINIC_UPDATED",
        "clinics",
        ctx.clinic.id,
        { name: d.name, verification_status: d.verification_status },
      );
    } catch {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Không thể lưu hồ sơ pháp lý phòng khám.",
        },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({
    clinic: updatedClinic,
    legalProfile,
  });
}
