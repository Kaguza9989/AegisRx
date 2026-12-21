import { NextResponse } from "next/server";
import { z } from "zod";

import {
  revokeNotificationConsent,
  saveNotificationConsentAndSubscription,
} from "@/lib/reminders/schedule-store";
import { isValidTimeZone } from "@/lib/reminders/timezone";
import { appendAuditLog } from "@/lib/security/crypto";
import { verifyPillboxAccess } from "@/lib/security/pillbox-access";
import { createAdminClient } from "@/lib/supabase/admin";

const subscribeSchema = z.object({
  consent: z.literal(true, {
    error: "Vui lòng tích đồng ý nhận thông báo nhắc uống thuốc.",
  }),
  timezone: z.string().trim().min(1).max(80).default("Asia/Ho_Chi_Minh"),
  device_platform: z.string().trim().max(60).optional(),
  subscription: z
    .object({
      endpoint: z.string().url(),
      keys: z.object({
        p256dh: z.string().min(10),
        auth: z.string().min(8),
      }),
    })
    .nullable()
    .optional(),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url().optional(),
});

export async function POST(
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
      { error: "Vui lòng xác nhận mở khóa Sổ thuốc trước khi bật thông báo." },
      { status: 401 },
    );
  }
  if (access.prescription.status === "CANCELLED") {
    return NextResponse.json(
      { error: "Đơn thuốc đã hủy — không thể đăng ký nhận nhắc uống thuốc." },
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

  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Thông tin đăng ký nhận thông báo chưa hợp lệ.",
      },
      { status: 400 },
    );
  }

  const tz = isValidTimeZone(parsed.data.timezone)
    ? parsed.data.timezone
    : "Asia/Ho_Chi_Minh";

  const admin = createAdminClient();
  const config = await saveNotificationConsentAndSubscription(admin, {
    prescriptionId: access.prescription.id,
    timezone: tz,
    devicePlatform: parsed.data.device_platform ?? null,
    userAgent: request.headers.get("user-agent"),
    subscription: parsed.data.subscription
      ? {
          endpoint: parsed.data.subscription.endpoint,
          p256dh: parsed.data.subscription.keys.p256dh,
          auth: parsed.data.subscription.keys.auth,
        }
      : null,
  });

  try {
    await appendAuditLog(
      access.prescription.clinic_id,
      "patient-pillbox",
      "REMINDER_CONSENT_UPDATED",
      "prescriptions",
      access.prescription.id,
      {
        channel: "WEB_PUSH",
        is_granted: true,
        timezone: tz,
        has_push_subscription: Boolean(parsed.data.subscription),
        device_platform: parsed.data.device_platform ?? null,
      },
    );
  } catch {
    // Không chặn người bệnh nếu audit gặp lỗi tạm
  }

  return NextResponse.json({
    ok: true,
    reminder_config: config,
  });
}

export async function DELETE(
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
      { error: "Vui lòng xác nhận mở khóa Sổ thuốc trước khi tắt thông báo." },
      { status: 401 },
    );
  }

  let endpoint: string | undefined;
  try {
    const raw = await request.json();
    const parsed = unsubscribeSchema.safeParse(raw);
    if (parsed.success) endpoint = parsed.data.endpoint;
  } catch {
    // DELETE không body vẫn hợp lệ (tắt tất cả thiết bị)
  }

  const admin = createAdminClient();
  const config = await revokeNotificationConsent(
    admin,
    access.prescription.id,
    endpoint,
  );

  try {
    await appendAuditLog(
      access.prescription.clinic_id,
      "patient-pillbox",
      "REMINDER_CONSENT_UPDATED",
      "prescriptions",
      access.prescription.id,
      {
        channel: "WEB_PUSH",
        is_granted: false,
      },
    );
  } catch {
    // ignore
  }

  return NextResponse.json({
    ok: true,
    reminder_config: config,
  });
}
