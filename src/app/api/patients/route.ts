import { NextResponse } from "next/server";

import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";
import type { ActiveIngredient, Patient } from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";
import { createPatientSchema } from "@/lib/validations/patient";

const PATIENT_COLUMNS =
  "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at";

const INGREDIENT_COLUMNS =
  "id, code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note";

export async function GET() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." },
      { status: 401 },
    );
  }

  if (ctx.dbError) {
    return NextResponse.json(
      { error: ctx.dbError, patients: [], activeIngredients: [] },
      { status: 503 },
    );
  }

  const [patientsRes, ingredientsRes] = await Promise.all([
    ctx.db
      .from("patients")
      .select(PATIENT_COLUMNS)
      .eq("clinic_id", ctx.clinic.id)
      .order("created_at", { ascending: false }),
    ctx.db
      .from("active_ingredients")
      .select(INGREDIENT_COLUMNS)
      .order("name", { ascending: true }),
  ]);

  if (patientsRes.error) {
    return NextResponse.json(
      {
        error: `Không thể tải danh sách bệnh nhân: ${patientsRes.error.message}`,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({
    patients: (patientsRes.data ?? []) as Patient[],
    activeIngredients: (ingredientsRes.data ?? []) as ActiveIngredient[],
  });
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

  const parsed = createPatientSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Thông tin bệnh nhân chưa hợp lệ. Vui lòng kiểm tra lại.",
        fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
      },
      { status: 400 },
    );
  }

  const { full_name, birth_year, weight_kg, phone, allergies, notes } =
    parsed.data;

  const { data: created, error: insertError } = await ctx.db
    .from("patients")
    .insert({
      clinic_id: ctx.clinic.id,
      full_name,
      birth_year,
      weight_kg,
      phone,
      allergies,
      notes,
    })
    .select(PATIENT_COLUMNS)
    .single<Patient>();

  if (insertError || !created) {
    return NextResponse.json(
      {
        error: `Không thể tạo hồ sơ bệnh nhân: ${insertError?.message ?? "lỗi không xác định"}`,
      },
      { status: 500 },
    );
  }

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "PATIENT_CREATED",
      "patients",
      created.id,
      {
        full_name: created.full_name,
        birth_year: created.birth_year,
        weight_kg: created.weight_kg,
        allergies: created.allergies,
      },
    );
  } catch {
    // Bỏ qua nếu bảng audit_logs chưa cấp quyền cho service_role
  }

  return NextResponse.json({ data: created }, { status: 201 });
}
