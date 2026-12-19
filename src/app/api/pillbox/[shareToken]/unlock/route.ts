import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";

import { parsePatientProfile } from "@/lib/patient-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Patient, Prescription } from "@/lib/types";

const unlockSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Vui lòng nhập đúng 4 chữ số."),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await context.params;
  if (!shareToken || shareToken.length < 8) {
    return NextResponse.json(
      { error: "Đường dẫn sổ thuốc không hợp lệ." },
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

  const parsed = unlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          "Vui lòng nhập đúng 4 số cuối điện thoại hoặc năm sinh (4 chữ số).",
      },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { data: rx } = await admin
    .from("prescriptions")
    .select("patient_id")
    .eq("share_token", shareToken)
    .maybeSingle<Pick<Prescription, "patient_id">>();

  if (!rx) {
    return NextResponse.json(
      { error: "Không tìm thấy sổ thuốc." },
      { status: 404 },
    );
  }

  const { data: patient } = await admin
    .from("patients")
    .select("phone, birth_year, notes")
    .eq("id", rx.patient_id)
    .maybeSingle<Pick<Patient, "phone" | "birth_year" | "notes">>();

  if (!patient) {
    return NextResponse.json(
      { error: "Không tìm thấy thông tin người bệnh." },
      { status: 404 },
    );
  }

  const inputCode = parsed.data.code;
  const phoneDigits = (patient.phone ?? "").replace(/\D/g, "");
  const last4Phone = phoneDigits.length >= 4 ? phoneDigits.slice(-4) : "";

  const { profile } = parsePatientProfile(patient.notes);
  const guardianDigits = profile.guardianPhone.replace(/\D/g, "");
  const last4Guardian =
    guardianDigits.length >= 4 ? guardianDigits.slice(-4) : "";

  const birthYearStr = patient.birth_year ? String(patient.birth_year) : "";

  const matched =
    inputCode === last4Phone ||
    inputCode === last4Guardian ||
    inputCode === birthYearStr;

  if (!matched) {
    return NextResponse.json(
      {
        error:
          "Mã xác nhận chưa khớp. Vui lòng nhập 4 số cuối số điện thoại hoặc năm sinh của người bệnh.",
      },
      { status: 403 },
    );
  }

  const cookieStore = await cookies();
  cookieStore.set(`agx_pb_${shareToken}`, "1", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return NextResponse.json({ unlocked: true });
}
