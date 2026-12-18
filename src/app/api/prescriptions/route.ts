import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";

import { loadClinicalReferenceBundle } from "@/lib/clinical/clinical-data";
import { generatePatientCounselingNote } from "@/lib/clinical/counseling-ai";
import { evaluatePrescriptionSafety } from "@/lib/clinical/safety-engine";
import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type Json,
  type Patient,
  type Prescription,
  type SafetyStatus,
} from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";
import { createPrescriptionSchema } from "@/lib/validations/prescription";

function generatePrescriptionCode(todayStr: string): string {
  const compactDate = todayStr.replaceAll("-", "");
  const suffix = randomBytes(2).toString("hex").toUpperCase();
  return `RX-${compactDate}-${suffix}`;
}

export async function GET() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError, prescriptions: [] }, { status: 503 });
  }

  const [prescRes, patientsRes] = await Promise.all([
    ctx.db
      .from("prescriptions")
      .select(PRESCRIPTION_PUBLIC_COLUMNS)
      .eq("clinic_id", ctx.clinic.id)
      .order("created_at", { ascending: false })
      .limit(30),
    ctx.db
      .from("patients")
      .select("id, full_name, birth_year, weight_kg, allergies")
      .eq("clinic_id", ctx.clinic.id),
  ]);

  if (prescRes.error) {
    return NextResponse.json(
      { error: `Không thể tải lịch sử đơn thuốc: ${prescRes.error.message}` },
      { status: 500 },
    );
  }

  const patientMap = new Map(
    (patientsRes.data ?? []).map((p) => [p.id as string, p]),
  );

  const enriched = ((prescRes.data ?? []) as Prescription[]).map((p) => ({
    ...p,
    patient_name:
      (patientMap.get(p.patient_id)?.full_name as string | undefined) ??
      "Bệnh nhân",
  }));

  return NextResponse.json({ prescriptions: enriched });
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

  const parsed = createPrescriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Thông tin kê đơn chưa hợp lệ. Vui lòng kiểm tra lại.",
        fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
      },
      { status: 400 },
    );
  }

  const {
    patient_id,
    items,
    diagnosis_note,
    override_reason,
    generate_ai_counseling,
  } = parsed.data;

  // 1. Xác thực bệnh nhân thuộc clinic
  const { data: patient, error: patientError } = await ctx.db
    .from("patients")
    .select(
      "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
    )
    .eq("id", patient_id)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<Patient>();

  if (patientError) {
    return NextResponse.json(
      { error: `Không thể kiểm tra hồ sơ bệnh nhân: ${patientError.message}` },
      { status: 500 },
    );
  }
  if (!patient) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ bệnh nhân thuộc cơ sở hiện tại." },
      { status: 404 },
    );
  }

  // 2. Chạy lại Safety Engine 100% xác định ở server (không tin kết quả từ client)
  const bundle = await loadClinicalReferenceBundle(ctx.db, ctx.clinic.id);
  const drugById = new Map(bundle.drugs.map((d) => [d.id, d]));

  for (const item of items) {
    if (!drugById.has(item.drug_id)) {
      return NextResponse.json(
        { error: "Một hoặc nhiều thuốc trong đơn không thuộc danh mục hợp lệ." },
        { status: 400 },
      );
    }
  }

  const evaluation = evaluatePrescriptionSafety({
    patient,
    items,
    drugs: bundle.drugs,
    ingredients: bundle.ingredients,
    drugIngredients: bundle.drugIngredients,
    interactions: bundle.interactions,
  });

  // 3. Khóa an toàn Override khi có cảnh báo CRITICAL
  if (evaluation.safety_report.overall_status === "CRITICAL") {
    if (!override_reason || override_reason.trim().length < 10) {
      return NextResponse.json(
        {
          error:
            "Đơn thuốc có cảnh báo NGHIÊM TRỌNG (CRITICAL). Bắt buộc nhập lý do vượt cảnh báo lâm sàng tối thiểu 10 ký tự.",
          safety_report: evaluation.safety_report,
        },
        { status: 400 },
      );
    }
  }

  const safetyStatus: SafetyStatus =
    evaluation.safety_report.overall_status === "CRITICAL"
      ? "CRITICAL_OVERRIDE"
      : evaluation.safety_report.overall_status === "WARNING"
        ? "WARNING"
        : "SAFE";

  // 4. Tính toán số lượng & tổng tiền + tạo lời dặn dò UX (Gemini + Fallback)
  const itemRows = items.map((item) => {
    const drug = drugById.get(item.drug_id)!;
    const quantity = Math.ceil(
      item.dose_units_per_take * item.doses_per_day * item.days_supply,
    );
    return {
      drug_id: item.drug_id,
      brand_name: drug.brand_name,
      unit: drug.unit,
      quantity,
      dose_units_per_take: item.dose_units_per_take,
      doses_per_day: item.doses_per_day,
      days_supply: item.days_supply,
      unit_price: Number(drug.unit_price),
    };
  });

  const totalAmount = itemRows.reduce(
    (sum, row) => sum + row.quantity * row.unit_price,
    0,
  );

  const counseling = generate_ai_counseling
    ? await generatePatientCounselingNote({
        patientName: patient.full_name,
        diagnosisNote: diagnosis_note,
        safetyReport: evaluation.safety_report,
        schedulePlan: evaluation.schedule_plan,
        drugSummaries: itemRows.map((r) => ({
          brand_name: r.brand_name,
          dose_units_per_take: r.dose_units_per_take,
          unit: r.unit,
          doses_per_day: r.doses_per_day,
          days_supply: r.days_supply,
        })),
      })
    : { formatted_text: "", source: "deterministic_fallback" as const };

  // 5. Tạo đơn DRAFT + prescription_items
  const { todayStr } = getVietnamTodayInfo();
  const code = generatePrescriptionCode(todayStr);

  const { data: createdPresc, error: prescInsertErr } = await ctx.db
    .from("prescriptions")
    .insert({
      clinic_id: ctx.clinic.id,
      patient_id: patient.id,
      code,
      diagnosis_note,
      status: "DRAFT",
      safety_status: safetyStatus,
      override_reason:
        safetyStatus === "CRITICAL_OVERRIDE" ? override_reason.trim() : null,
      safety_report: evaluation.safety_report as unknown as Json,
      schedule_plan: evaluation.schedule_plan as unknown as Json,
      counseling_note: counseling.formatted_text,
      total_amount: Math.round(totalAmount),
    })
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .single<Prescription>();

  if (prescInsertErr || !createdPresc) {
    return NextResponse.json(
      {
        error: `Không thể khởi tạo đơn thuốc: ${prescInsertErr?.message ?? "lỗi không xác định"}`,
      },
      { status: 500 },
    );
  }

  const { error: itemsInsertErr } = await ctx.db
    .from("prescription_items")
    .insert(
      itemRows.map((row) => ({
        prescription_id: createdPresc.id,
        drug_id: row.drug_id,
        quantity: row.quantity,
        dose_units_per_take: row.dose_units_per_take,
        doses_per_day: row.doses_per_day,
        days_supply: row.days_supply,
        unit_price: row.unit_price,
      })),
    );

  if (itemsInsertErr) {
    await ctx.db.from("prescriptions").delete().eq("id", createdPresc.id);
    return NextResponse.json(
      { error: `Không thể lưu danh sách thuốc trong đơn: ${itemsInsertErr.message}` },
      { status: 500 },
    );
  }

  // 6. Gọi RPC nguyên tử dispense_prescription_fefo (FOR UPDATE khóa lô, bỏ qua lô hết hạn)
  const { data: rpcData, error: rpcError } = await ctx.db.rpc(
    "dispense_prescription_fefo",
    {
      p_prescription_id: createdPresc.id,
      p_clinic_id: ctx.clinic.id,
    },
  );

  if (rpcError) {
    // Dọn đơn nháp khi thiếu tồn kho hợp lệ
    await ctx.db.from("prescriptions").delete().eq("id", createdPresc.id);

    const rawMsg = rpcError.message || "";
    const friendlyMsg = rawMsg.includes("INSUFFICIENT_VALID_STOCK")
      ? rawMsg.replace(/^.*INSUFFICIENT_VALID_STOCK:\s*/i, "")
      : `Xuất kho FEFO thất bại: ${rawMsg}`;

    return NextResponse.json(
      { error: friendlyMsg },
      { status: 409 },
    );
  }

  // Đọc lại đơn đã cập nhật trạng thái DISPENSED
  const { data: dispensedPresc } = await ctx.db
    .from("prescriptions")
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .eq("id", createdPresc.id)
    .single<Prescription>();

  // 7. Ghi nhật ký kiểm toán SHA-256 bất biến
  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      safetyStatus === "CRITICAL_OVERRIDE"
        ? "PRESCRIPTION_DISPENSED_OVERRIDE"
        : "PRESCRIPTION_DISPENSED",
      "prescriptions",
      createdPresc.id,
      {
        code: createdPresc.code,
        patient_id: patient.id,
        patient_name: patient.full_name,
        safety_status: safetyStatus,
        override_reason:
          safetyStatus === "CRITICAL_OVERRIDE" ? override_reason.trim() : null,
        total_amount: Math.round(totalAmount),
        counseling_source: counseling.source,
        allocations: (rpcData as { allocations?: Json } | null)?.allocations ?? [],
      },
    );
  } catch {
    // Không làm fail giao dịch đã xuất kho nếu ghi audit gặp sự cố tạm thời
  }

  return NextResponse.json(
    {
      prescription: dispensedPresc ?? {
        ...createdPresc,
        status: "DISPENSED",
      },
      allocations:
        (rpcData as { allocations?: unknown[] } | null)?.allocations ?? [],
      counseling_source: counseling.source,
    },
    { status: 201 },
  );
}