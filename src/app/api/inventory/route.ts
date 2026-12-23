import { NextResponse } from "next/server";

import {
  fetchClinicCatalogDrugs,
  getClinicSessionContext,
  getVietnamTodayInfo,
} from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";
import type { Drug, InventoryBatch } from "@/lib/types";
import { zodIssuesToFieldErrors } from "@/lib/validations/auth";
import { createBatchSchema } from "@/lib/validations/inventory";

const BATCH_COLUMNS =
  "id, clinic_id, drug_id, batch_number, expiry_date, quantity_initial, quantity_remaining, cost_price, created_at, updated_at";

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
      { error: ctx.dbError, drugs: [], batches: [] },
      { status: 503 },
    );
  }

  const { todayStr } = getVietnamTodayInfo();

  const [drugs, batchesRes] = await Promise.all([
    fetchClinicCatalogDrugs(ctx.db, ctx.clinic.id),
    ctx.db
      .from("inventory_batches")
      .select(BATCH_COLUMNS)
      .eq("clinic_id", ctx.clinic.id)
      .order("expiry_date", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  if (batchesRes.error) {
    return NextResponse.json(
      { error: `Không thể tải danh sách lô kho: ${batchesRes.error.message}` },
      { status: 500 },
    );
  }

  return NextResponse.json({
    drugs,
    batches: (batchesRes.data ?? []) as InventoryBatch[],
    todayStr,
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

  const parsed = createBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Dữ liệu nhập lô thuốc chưa hợp lệ. Vui lòng kiểm tra lại.",
        fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
      },
      { status: 400 },
    );
  }

  const { drug_id, batch_number, expiry_date, quantity, cost_price } =
    parsed.data;

  const { todayStr } = getVietnamTodayInfo();
  if (expiry_date < todayStr) {
    return NextResponse.json(
      {
        error: "Lô thuốc đã hết hạn sử dụng — không được phép nhập kho.",
        fieldErrors: {
          expiry_date: "Lô thuốc đã hết hạn sử dụng — không được phép nhập kho",
        },
      },
      { status: 400 },
    );
  }

  // Kiểm tra thuốc tồn tại và thuộc phạm vi cơ sở hoặc global
  const { data: drug, error: drugError } = await ctx.db
    .from("drugs")
    .select("id, clinic_id, code, brand_name, unit, is_global")
    .eq("id", drug_id)
    .maybeSingle<
      Pick<Drug, "id" | "clinic_id" | "code" | "brand_name" | "unit" | "is_global">
    >();

  if (drugError) {
    return NextResponse.json(
      { error: `Không thể kiểm tra danh mục thuốc: ${drugError.message}` },
      { status: 500 },
    );
  }

  if (!drug || (!drug.is_global && drug.clinic_id !== ctx.clinic.id)) {
    return NextResponse.json(
      { error: "Không tìm thấy thuốc hợp lệ trong danh mục của cơ sở." },
      { status: 404 },
    );
  }

  const { data: inserted, error: insertError } = await ctx.db
    .from("inventory_batches")
    .insert({
      clinic_id: ctx.clinic.id,
      drug_id: drug.id,
      batch_number,
      expiry_date,
      quantity_initial: quantity,
      quantity_remaining: quantity,
      cost_price: Math.round(cost_price),
    })
    .select(BATCH_COLUMNS)
    .single<InventoryBatch>();

  if (insertError || !inserted) {
    if (insertError?.code === "23505") {
      return NextResponse.json(
        {
          error:
            "Mã lô này đã tồn tại cho thuốc đã chọn trong kho của cơ sở.",
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      {
        error: `Không thể nhập lô thuốc mới: ${insertError?.message ?? "lỗi không xác định"}`,
      },
      { status: 500 },
    );
  }

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "BATCH_CREATED",
      "inventory_batches",
      inserted.id,
      {
        drug_id: drug.id,
        drug_code: drug.code,
        brand_name: drug.brand_name,
        batch_number: inserted.batch_number,
        expiry_date: inserted.expiry_date,
        quantity_initial: inserted.quantity_initial,
        cost_price: inserted.cost_price,
      },
    );
  } catch {
    // Bỏ qua nếu bảng audit_logs chưa cấp quyền cho service_role
  }

  return NextResponse.json({ data: inserted }, { status: 201 });
}
