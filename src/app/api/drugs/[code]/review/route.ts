import { NextResponse } from "next/server";
import { z } from "zod";

import { DRUG_REVIEW_ENTITY_TYPE } from "@/lib/clinical/drug-lookup";
import { getClinicSessionContext } from "@/lib/db-server";
import { isMissingSchemaError } from "@/lib/schema-compat";
import { appendAuditLog } from "@/lib/security/crypto";

const reviewSchema = z.object({
  review_status: z.enum(["VERIFIED", "PENDING_REVIEW"]),
  reviewed_by: z
    .string()
    .trim()
    .min(2, "Vui lòng nhập họ tên dược sĩ / bác sĩ kiểm tra")
    .max(120),
  review_note: z.string().trim().max(500).optional().default(""),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để thực hiện thẩm định thuốc." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError }, { status: 503 });
  }

  const { code } = await context.params;
  const normalizedCode = code.trim().toUpperCase();
  if (!normalizedCode) {
    return NextResponse.json({ error: "Mã thuốc không hợp lệ." }, { status: 400 });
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

  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Thông tin thẩm định chưa hợp lệ." },
      { status: 400 },
    );
  }

  const { data: drug, error: drugErr } = await ctx.db
    .from("drugs")
    .select("id, code, brand_name, clinic_id, is_global")
    .ilike("code", normalizedCode)
    .maybeSingle<{
      id: string;
      code: string;
      brand_name: string;
      clinic_id: string | null;
      is_global: boolean;
    }>();

  if (drugErr || !drug) {
    return NextResponse.json(
      { error: "Không tìm thấy thuốc trong danh mục." },
      { status: 404 },
    );
  }

  if (!drug.is_global && drug.clinic_id !== ctx.clinic.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền thẩm định thuốc của cơ sở khác." },
      { status: 403 },
    );
  }

  const nowIso = new Date().toISOString();

  // Cập nhật trực tiếp vào bảng drugs nếu các cột chuyên khảo đã được migrate
  try {
    const { error: updErr } = await ctx.db
      .from("drugs")
      .update({
        review_status: parsed.data.review_status,
        reviewed_by: parsed.data.reviewed_by,
        reviewed_at: nowIso,
        review_note: parsed.data.review_note || null,
      })
      .eq("id", drug.id);
    if (updErr && !isMissingSchemaError(updErr)) {
      void updErr;
    }
  } catch {
    // Fallback sang nhật ký audit_logs bên dưới
  }

  await appendAuditLog(
    ctx.clinic.id,
    ctx.userEmail,
    "DRUG_PHARMACIST_REVIEWED",
    DRUG_REVIEW_ENTITY_TYPE,
    drug.id,
    {
      drug_code: drug.code,
      brand_name: drug.brand_name,
      review_status: parsed.data.review_status,
      reviewed_by: parsed.data.reviewed_by,
      reviewed_at: nowIso,
      review_note: parsed.data.review_note || null,
    },
  );

  return NextResponse.json({
    ok: true,
    review: {
      drug_code: drug.code,
      review_status: parsed.data.review_status,
      reviewed_by: parsed.data.reviewed_by,
      reviewed_at: nowIso,
      review_note: parsed.data.review_note || null,
    },
  });
}
