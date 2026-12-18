import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog, generateApiKey } from "@/lib/security/crypto";
import { API_KEY_PUBLIC_COLUMNS, type ApiKey } from "@/lib/types";

const createApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Tên API key phải từ 2 ký tự trở lên")
    .max(80, "Tên API key tối đa 80 ký tự"),
});

export async function GET() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError, apiKeys: [] }, { status: 503 });
  }

  const { data, error } = await ctx.db
    .from("api_keys")
    .select(API_KEY_PUBLIC_COLUMNS)
    .eq("clinic_id", ctx.clinic.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: `Không thể tải danh sách API keys: ${error.message}` },
      { status: 500 },
    );
  }

  return NextResponse.json({ apiKeys: (data ?? []) as ApiKey[] });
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

  const parsed = createApiKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Tên khóa không hợp lệ." },
      { status: 400 },
    );
  }

  const { rawKey, keyPrefix, keyHash } = generateApiKey();

  const { data: created, error } = await ctx.db
    .from("api_keys")
    .insert({
      clinic_id: ctx.clinic.id,
      name: parsed.data.name,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      is_active: true,
    })
    .select(API_KEY_PUBLIC_COLUMNS)
    .single<ApiKey>();

  if (error || !created) {
    return NextResponse.json(
      { error: `Không thể tạo API key: ${error?.message ?? "lỗi không xác định"}` },
      { status: 500 },
    );
  }

  try {
    await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "API_KEY_CREATED",
      "api_keys",
      created.id,
      { name: created.name, key_prefix: created.key_prefix },
    );
  } catch {
    // ignore
  }

  return NextResponse.json(
    {
      apiKey: created,
      rawKey,
    },
    { status: 201 },
  );
}