import { NextResponse } from "next/server";

import { loadReminderState } from "@/lib/reminders/schedule-store";
import { getLocalClockInTimeZone } from "@/lib/reminders/timezone";
import { sendWebPushNotification } from "@/lib/reminders/web-push-server";
import {
  createPushActionToken,
  verifyPillboxAccess,
} from "@/lib/security/pillbox-access";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(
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
      { error: "Vui lòng xác nhận mở khóa Sổ thuốc trước." },
      { status: 401 },
    );
  }
  if (access.prescription.status === "CANCELLED") {
    return NextResponse.json(
      { error: "Đơn thuốc đã hủy nên không gửi thông báo nhắc." },
      { status: 409 },
    );
  }

  const admin = createAdminClient();
  const state = await loadReminderState(admin, access.prescription.id);
  if (!state || !state.config.is_granted || state.subscriptions.length === 0) {
    return NextResponse.json(
      {
        error:
          "Thiết bị này chưa bật thông báo đẩy Web Push. Hãy bật thông báo trước khi gửi thử.",
      },
      { status: 400 },
    );
  }

  const clock = getLocalClockInTimeZone(new Date(), state.config.timezone);
  const firstActive =
    state.config.schedules.find((s) => s.status === "ACTIVE") ??
    state.config.schedules[0];
  const period = firstActive?.period ?? "MORNING";
  const drugListText = firstActive?.drugs_summary
    .map((d) => `${d.brand_name} (${d.dose_text})`)
    .join(", ");

  const actionToken = createPushActionToken(
    shareToken,
    clock.localDate,
    period,
  );

  let sent = 0;
  let lastError: string | undefined;
  for (const sub of state.subscriptions) {
    const res = await sendWebPushNotification(sub, {
      title: `Thông báo thử — Đã đến giờ uống thuốc (${clock.localTime})`,
      body: drugListText
        ? `Ví dụ cữ nhắc: ${drugListText}. Bạn có thể bấm "Đã uống" ngay trên thông báo.`
        : "Thông báo nhắc uống thuốc đang hoạt động tốt trên thiết bị của bạn.",
      url: `/p/${shareToken}`,
      tag: `aegisrx-test-${access.prescription.id}`,
      shareToken,
      period,
      doseDate: clock.localDate,
      actionToken,
    });
    if (res.ok) sent += 1;
    else lastError = res.error;
  }

  if (sent === 0) {
    return NextResponse.json(
      {
        error:
          lastError ??
          "Không gửi được thông báo thử đến thiết bị này. Vui lòng tắt rồi bật lại thông báo.",
      },
      { status: 502 },
    );
  }

  return NextResponse.json({
    ok: true,
    sent,
    local_time: clock.localTime,
    timezone: clock.timeZone,
  });
}
