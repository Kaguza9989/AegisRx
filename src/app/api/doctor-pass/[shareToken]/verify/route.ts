import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { appendAuditLog, hashSha256 } from "@/lib/security/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  Clinic,
  Drug,
  Patient,
  PrescriptionItem,
  PrescriptionRow,
} from "@/lib/types";

const pinSchema = z.object({
  pin: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Mã PIN phải gồm đúng 4 chữ số"),
});

// Bộ đếm sai PIN phía server (tự hủy sau 5 lần nhập sai)
const MAX_ATTEMPTS = 5;
const failedAttemptStore = new Map<string, number>();

export async function POST(
  request: Request,
  context: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await context.params;
  if (!shareToken || shareToken.length < 8) {
    return NextResponse.json(
      { error: "Liên kết Doctor Pass không hợp lệ." },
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

  const parsed = pinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Mã PIN không hợp lệ." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("prescriptions")
    .select(
      "id, clinic_id, patient_id, code, diagnosis_note, status, safety_status, override_reason, safety_report, schedule_plan, counseling_note, total_amount, share_token, doctor_pass_pin_hash, doctor_pass_expires_at, dispensed_at, created_at",
    )
    .eq("share_token", shareToken)
    .maybeSingle<PrescriptionRow>();

  if (error || !row) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ đơn thuốc tương ứng." },
      { status: 404 },
    );
  }

  if (!row.doctor_pass_pin_hash || !row.doctor_pass_expires_at) {
    return NextResponse.json(
      {
        error:
          "Đơn thuốc này chưa được cấp mã Doctor Pass hoặc mã đã bị thu hồi / tự hủy.",
      },
      { status: 410 },
    );
  }

  const expiresMs = new Date(row.doctor_pass_expires_at).getTime();
  if (Number.isNaN(expiresMs) || expiresMs <= Date.now()) {
    // Tự hủy hash đã hết hạn
    await admin
      .from("prescriptions")
      .update({ doctor_pass_pin_hash: null })
      .eq("id", row.id);

    return NextResponse.json(
      { error: "Mã Doctor Pass đã hết hạn 15 phút và tự hủy để bảo mật." },
      { status: 410 },
    );
  }

  const expectedBuf = Buffer.from(row.doctor_pass_pin_hash, "hex");
  const candidateHash = hashSha256(`${shareToken}:${parsed.data.pin}`);
  const candidateBuf = Buffer.from(candidateHash, "hex");

  const isMatch =
    expectedBuf.length === candidateBuf.length &&
    timingSafeEqual(expectedBuf, candidateBuf);

  if (!isMatch) {
    const attempts = (failedAttemptStore.get(shareToken) ?? 0) + 1;
    failedAttemptStore.set(shareToken, attempts);

    if (attempts >= MAX_ATTEMPTS) {
      failedAttemptStore.delete(shareToken);
      await admin
        .from("prescriptions")
        .update({
          doctor_pass_pin_hash: null,
          doctor_pass_expires_at: null,
        })
        .eq("id", row.id);

      try {
        await appendAuditLog(
          row.clinic_id,
          "doctor-pass-zero-trust",
          "DOCTOR_PASS_SELF_DESTRUCTED",
          "prescriptions",
          row.id,
          { code: row.code, reason: "MAX_FAILED_PIN_ATTEMPTS" },
        );
      } catch {
        // ignore
      }

      return NextResponse.json(
        {
          error:
            "Nhập sai mã PIN quá 5 lần. Mã Doctor Pass đã tự hủy ngay lập tức theo chính sách Zero-Trust.",
          remaining_attempts: 0,
          destroyed: true,
        },
        { status: 429 },
      );
    }

    return NextResponse.json(
      {
        error: `Mã PIN không chính xác. Còn ${MAX_ATTEMPTS - attempts} lần thử trước khi thẻ tự hủy.`,
        remaining_attempts: MAX_ATTEMPTS - attempts,
      },
      { status: 401 },
    );
  }

  // PIN chính xác -> tải hồ sơ lâm sàng đầy đủ (không trả về doctor_pass_pin_hash)
  failedAttemptStore.delete(shareToken);

  const [clinicRes, patientRes, itemsRes] = await Promise.all([
    admin
      .from("clinics")
      .select("id, name, address, phone")
      .eq("id", row.clinic_id)
      .maybeSingle<Pick<Clinic, "id" | "name" | "address" | "phone">>(),
    admin
      .from("patients")
      .select("id, full_name, birth_year, weight_kg, phone, allergies, notes")
      .eq("id", row.patient_id)
      .maybeSingle<
        Pick<
          Patient,
          "id" | "full_name" | "birth_year" | "weight_kg" | "phone" | "allergies" | "notes"
        >
      >(),
    admin
      .from("prescription_items")
      .select(
        "id, prescription_id, drug_id, quantity, dose_units_per_take, doses_per_day, days_supply, unit_price, allocated_batches",
      )
      .eq("prescription_id", row.id),
  ]);

  const items = (itemsRes.data ?? []) as PrescriptionItem[];
  const drugIds = Array.from(new Set(items.map((i) => i.drug_id)));
  let drugMap = new Map<string, Pick<Drug, "id" | "code" | "brand_name" | "unit">>();
  if (drugIds.length > 0) {
    const drugsRes = await admin
      .from("drugs")
      .select("id, code, brand_name, unit")
      .in("id", drugIds);
    drugMap = new Map(
      ((drugsRes.data ?? []) as Pick<Drug, "id" | "code" | "brand_name" | "unit">[]).map(
        (d) => [d.id, d],
      ),
    );
  }

  try {
    await appendAuditLog(
      row.clinic_id,
      "doctor-pass-zero-trust",
      "DOCTOR_PASS_VERIFIED",
      "prescriptions",
      row.id,
      { code: row.code },
    );
  } catch {
    // ignore
  }

  return NextResponse.json({
    dossier: {
      clinic: clinicRes.data,
      patient: patientRes.data,
      prescription: {
        id: row.id,
        code: row.code,
        diagnosis_note: row.diagnosis_note,
        status: row.status,
        safety_status: row.safety_status,
        override_reason: row.override_reason,
        safety_report: row.safety_report,
        schedule_plan: row.schedule_plan,
        counseling_note: row.counseling_note,
        total_amount: row.total_amount,
        dispensed_at: row.dispensed_at,
        created_at: row.created_at,
        doctor_pass_expires_at: row.doctor_pass_expires_at,
      },
      items: items.map((item) => ({
        ...item,
        brand_name: drugMap.get(item.drug_id)?.brand_name ?? "Biệt dược",
        drug_code: drugMap.get(item.drug_id)?.code ?? "",
        unit: drugMap.get(item.drug_id)?.unit ?? "viên",
      })),
    },
  });
}