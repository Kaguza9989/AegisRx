import { NextResponse } from "next/server";

import { loadClinicalReferenceBundle } from "@/lib/clinical/clinical-data";
import { evaluatePrescriptionSafety } from "@/lib/clinical/safety-engine";
import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import type { Patient } from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";
import { evaluatePrescriptionSchema } from "@/lib/validations/prescription";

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

  const parsed = evaluatePrescriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Dữ liệu kiểm duyệt đơn thuốc chưa hợp lệ.",
        fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
      },
      { status: 400 },
    );
  }

  const { patient_id, items } = parsed.data;

  const { data: patient, error: patientError } = await ctx.db
    .from("patients")
    .select("id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at")
    .eq("id", patient_id)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<Patient>();

  if (patientError) {
    return NextResponse.json(
      { error: `Không thể tải hồ sơ bệnh nhân: ${patientError.message}` },
      { status: 500 },
    );
  }
  if (!patient) {
    return NextResponse.json(
      { error: "Không tìm thấy bệnh nhân thuộc cơ sở hiện tại." },
      { status: 404 },
    );
  }

  const { currentYear } = getVietnamTodayInfo();
  const bundle = await loadClinicalReferenceBundle(ctx.db, ctx.clinic.id);
  const evaluation = evaluatePrescriptionSafety({
    patient,
    items,
    drugs: bundle.drugs,
    ingredients: bundle.ingredients,
    drugIngredients: bundle.drugIngredients,
    interactions: bundle.interactions,
    currentYear,
  });

  const drugById = new Map(bundle.drugs.map((d) => [d.id, d]));
  const stockChecks = items.map((item) => {
    const drug = drugById.get(item.drug_id);
    const requiredQuantity = Math.ceil(
      item.dose_units_per_take * item.doses_per_day * item.days_supply,
    );
    const available = bundle.availableStockByDrug[item.drug_id] ?? 0;
    const expired = bundle.expiredStockByDrug[item.drug_id] ?? 0;
    return {
      drug_id: item.drug_id,
      brand_name: drug?.brand_name ?? "Thuốc không xác định",
      unit: drug?.unit ?? "viên",
      required_quantity: requiredQuantity,
      available_valid_stock: available,
      expired_locked_stock: expired,
      sufficient: available >= requiredQuantity,
      line_total: requiredQuantity * Number(drug?.unit_price ?? 0),
    };
  });

  const totalAmount = stockChecks.reduce((sum, s) => sum + s.line_total, 0);

  return NextResponse.json({
    ...evaluation,
    stock_checks: stockChecks,
    all_stock_sufficient: stockChecks.every((s) => s.sufficient),
    total_amount: totalAmount,
  });
}