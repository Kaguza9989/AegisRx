import { NextResponse } from "next/server";
import { z } from "zod";

import { getVietnamTodayInfo } from "@/lib/db-server";
import {
  extractPrescriptionMeta,
  getCheckinKey,
  mergePrescriptionMeta,
  type DosePeriod,
} from "@/lib/prescription-meta";
import { isMissingSchemaError } from "@/lib/schema-compat";
import { verifyPillboxAccess } from "@/lib/security/pillbox-access";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json, Prescription } from "@/lib/types";

const checkinSchema = z.object({
  period: z.enum(["MORNING", "NOON", "EVENING"]),
  dose_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  taken: z.boolean().optional(),
  status: z.enum(["TAKEN", "MISSED"]).optional(),
  source: z
    .enum(["PATIENT_WEB", "PUSH_ACTION", "AUTO_MISSED", "CLINIC"])
    .optional()
    .default("PATIENT_WEB"),
  note: z.string().trim().max(200).optional().default(""),
  action_token: z.string().trim().max(200).optional(),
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
      { error: "Thông tin ghi nhận cữ uống thuốc không hợp lệ." },
      { status: 400 },
    );
  }

  const { todayStr } = getVietnamTodayInfo();
  const doseDate = parsed.data.dose_date ?? todayStr;
  const period = parsed.data.period as DosePeriod;

  // Bắt buộc kiểm tra quyền truy cập Sổ thuốc (cookie, chủ phòng khám, hoặc action_token ký HMAC)
  const access = await verifyPillboxAccess(shareToken, {
    actionToken: parsed.data.action_token,
    doseDate,
    period,
  });

  if (!access.prescription) {
    return NextResponse.json(
      { error: "Không tìm thấy sổ thuốc." },
      { status: 404 },
    );
  }
  if (!access.authorized) {
    return NextResponse.json(
      { error: "Vui lòng xác nhận mở khóa Sổ thuốc trước khi ghi nhận uống thuốc." },
      { status: 401 },
    );
  }
  if (access.prescription.status === "CANCELLED") {
    return NextResponse.json(
      { error: "Đơn thuốc đã được bác sĩ hủy — không ghi nhận cữ uống mới." },
      { status: 409 },
    );
  }

  const isTaken =
    parsed.data.status !== undefined
      ? parsed.data.status === "TAKEN"
      : parsed.data.taken !== undefined
        ? parsed.data.taken
        : true;
  const statusLabel = isTaken ? "TAKEN" : "MISSED";

  const admin = createAdminClient();
  const { data: rx, error: fetchErr } = await admin
    .from("prescriptions")
    .select("id, safety_report")
    .eq("id", access.prescription.id)
    .maybeSingle<Pick<Prescription, "id" | "safety_report">>();

  if (fetchErr || !rx) {
    return NextResponse.json(
      { error: "Không tìm thấy sổ thuốc." },
      { status: 404 },
    );
  }

  const key = getCheckinKey(doseDate, period);
  const nowIso = new Date().toISOString();

  const currentMeta = extractPrescriptionMeta(rx.safety_report);
  const nextCheckins = {
    ...(currentMeta.dose_checkins ?? {}),
    [key]: {
      taken: isTaken,
      taken_at: nowIso,
      source: parsed.data.source,
      note: parsed.data.note,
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

  // Đồng bộ sang bảng prescription_dose_logs (hỗ trợ cả DB đã migrate cột mới lẫn DB cũ)
  try {
    let logRes = await admin.from("prescription_dose_logs").upsert(
      {
        prescription_id: rx.id,
        share_token: shareToken,
        dose_date: doseDate,
        period,
        taken: isTaken,
        status: statusLabel,
        source: parsed.data.source,
        note: parsed.data.note,
        taken_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: "prescription_id,dose_date,period" },
    );
    if (logRes.error && isMissingSchemaError(logRes.error)) {
      logRes = await admin.from("prescription_dose_logs").upsert(
        {
          prescription_id: rx.id,
          share_token: shareToken,
          dose_date: doseDate,
          period,
          taken: isTaken,
          taken_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "prescription_id,dose_date,period" },
      );
    }
  } catch {
    // Bỏ qua lỗi đồng bộ phụ
  }

  return NextResponse.json({
    key,
    status: statusLabel,
    record: nextCheckins[key],
    dose_checkins: nextCheckins,
  });
}
