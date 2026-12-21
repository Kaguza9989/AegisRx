import { NextResponse } from "next/server";
import { z } from "zod";

import type { DosePeriod } from "@/lib/prescription-meta";
import {
  loadReminderState,
  syncReminderSchedulesForPrescription,
} from "@/lib/reminders/schedule-store";
import { isValidTimeZone } from "@/lib/reminders/timezone";
import { isWebPushConfigured } from "@/lib/reminders/web-push-server";
import { verifyPillboxAccess } from "@/lib/security/pillbox-access";
import { createAdminClient } from "@/lib/supabase/admin";

const updateRemindersSchema = z.object({
  timezone: z.string().trim().min(1).max(80).optional(),
  times: z
    .object({
      MORNING: z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .optional(),
      NOON: z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .optional(),
      EVENING: z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .optional(),
    })
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await context.params;
  const access = await verifyPillboxAccess(shareToken);
  if (!access.prescription) {
    return NextResponse.json(
      { error: "Không tìm thấy sổ thuốc." },
      { status: 404 },
    );
  }
  if (!access.authorized) {
    return NextResponse.json(
      { error: "Vui lòng xác nhận mở khóa Sổ thuốc trước khi xem lịch nhắc." },
      { status: 401 },
    );
  }

  const admin = createAdminClient();
  const state = await loadReminderState(admin, access.prescription.id);
  if (!state) {
    return NextResponse.json(
      { error: "Chưa tải được lịch nhắc thuốc." },
      { status: 404 },
    );
  }

  return NextResponse.json({
    prescription_status: state.prescriptionStatus,
    push_configured: isWebPushConfigured(),
    vapid_public_key: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
    active_subscription_count: state.subscriptions.length,
    reminder_config: state.config,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await context.params;
  const access = await verifyPillboxAccess(shareToken);
  if (!access.prescription) {
    return NextResponse.json(
      { error: "Không tìm thấy sổ thuốc." },
      { status: 404 },
    );
  }
  if (!access.authorized) {
    return NextResponse.json(
      { error: "Vui lòng xác nhận mở khóa Sổ thuốc trước khi sửa giờ nhắc." },
      { status: 401 },
    );
  }
  if (access.prescription.status === "CANCELLED") {
    return NextResponse.json(
      { error: "Đơn thuốc đã bị hủy nên không thể bật hoặc chỉnh lịch nhắc." },
      { status: 409 },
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

  const parsed = updateRemindersSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Giờ nhắc hoặc múi giờ chưa đúng định dạng." },
      { status: 400 },
    );
  }

  if (parsed.data.timezone && !isValidTimeZone(parsed.data.timezone)) {
    return NextResponse.json(
      { error: "Múi giờ không hợp lệ theo chuẩn IANA." },
      { status: 400 },
    );
  }

  const overrideTimes: Partial<Record<DosePeriod, string>> = {};
  if (parsed.data.times?.MORNING) overrideTimes.MORNING = parsed.data.times.MORNING;
  if (parsed.data.times?.NOON) overrideTimes.NOON = parsed.data.times.NOON;
  if (parsed.data.times?.EVENING) overrideTimes.EVENING = parsed.data.times.EVENING;

  const admin = createAdminClient();
  const updated = await syncReminderSchedulesForPrescription(
    admin,
    access.prescription.id,
    {
      timezone: parsed.data.timezone,
      overrideTimes,
      bumpVersion: true,
      preserveConsent: true,
    },
  );

  return NextResponse.json({
    ok: true,
    reminder_config: updated,
  });
}
