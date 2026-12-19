import { NextResponse } from "next/server";
import { z } from "zod";

import { getVietnamTodayInfo } from "@/lib/db-server";
import {
  extractPrescriptionMeta,
  getCheckinKey,
  mergePrescriptionMeta,
  type DosePeriod,
} from "@/lib/prescription-meta";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json, Prescription } from "@/lib/types";

const checkinSchema = z.object({
  period: z.enum(["MORNING", "NOON", "EVENING"]),
  taken: z.boolean().default(true),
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

  const parsed = checkinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Buổi uống thuốc không hợp lệ." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { data: rx, error: fetchErr } = await admin
    .from("prescriptions")
    .select("id, safety_report")
    .eq("share_token", shareToken)
    .maybeSingle<Pick<Prescription, "id" | "safety_report">>();

  if (fetchErr || !rx) {
    return NextResponse.json(
      { error: "Không tìm thấy sổ thuốc." },
      { status: 404 },
    );
  }

  const { todayStr } = getVietnamTodayInfo();
  const key = getCheckinKey(todayStr, parsed.data.period as DosePeriod);
  const nowIso = new Date().toISOString();

  const currentMeta = extractPrescriptionMeta(rx.safety_report);
  const nextCheckins = {
    ...(currentMeta.dose_checkins ?? {}),
    [key]: {
      taken: parsed.data.taken,
      taken_at: nowIso,
    },
  };

  const nextSafetyReport = mergePrescriptionMeta(rx.safety_report, {
    dose_checkins: nextCheckins,
  });

  const { error: updateErr } = await admin
    .from("prescriptions")
    .update({ safety_report: nextSafetyReport as unknown as Json })
    .eq("id", rx.id);

  if (updateErr) {
    return NextResponse.json(
      { error: "Không thể lưu trạng thái uống thuốc." },
      { status: 500 },
    );
  }

  // Đồng bộ cơ hội sang bảng prescription_dose_logs (bỏ qua nếu chưa chạy update_schema.sql)
  try {
    const { error: logErr } = await admin.from("prescription_dose_logs").upsert(
      {
        prescription_id: rx.id,
        share_token: shareToken,
        dose_date: todayStr,
        period: parsed.data.period,
        taken: parsed.data.taken,
        taken_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: "prescription_id,dose_date,period" },
    );
    if (logErr) {
      // Giữ tương thích ngược nếu bảng chưa được tạo trên Supabase
      void logErr;
    }
  } catch {
    // Bỏ qua lỗi đồng bộ phụ
  }

  return NextResponse.json({
    key,
    record: nextCheckins[key],
    dose_checkins: nextCheckins,
  });
}
