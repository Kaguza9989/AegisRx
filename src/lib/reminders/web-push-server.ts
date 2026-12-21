import "server-only";

import * as webpush from "web-push";

export interface PushPayloadData {
  title: string;
  body: string;
  url: string;
  tag: string;
  shareToken: string;
  period: "MORNING" | "NOON" | "EVENING";
  doseDate: string;
  actionToken: string;
}

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  timezone: string;
  user_agent: string | null;
  is_active: boolean;
  last_notified_at: string | null;
}

let vapidConfigured = false;

export function isWebPushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY,
  );
}

function ensureVapidConfigured() {
  if (vapidConfigured) return;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:hotro@aegisrx.vn";
  if (!pub || !priv) {
    throw new Error("Thiếu cấu hình khóa VAPID cho thông báo đẩy Web Push.");
  }
  webpush.setVapidDetails(subject, pub, priv);
  vapidConfigured = true;
}

export async function sendWebPushNotification(
  sub: Pick<StoredPushSubscription, "endpoint" | "p256dh" | "auth">,
  payload: PushPayloadData,
): Promise<{ ok: boolean; expired: boolean; statusCode?: number; error?: string }> {
  if (!isWebPushConfigured()) {
    return {
      ok: false,
      expired: false,
      error: "Chưa cấu hình VAPID_PRIVATE_KEY / NEXT_PUBLIC_VAPID_PUBLIC_KEY.",
    };
  }

  ensureVapidConfigured();

  try {
    const res = await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
      },
      JSON.stringify({
        ...payload,
        icon: "/icons/icon-192x192.png",
        badge: "/icons/icon-192x192.png",
      }),
      { TTL: 60 * 30 },
    );
    return { ok: true, expired: false, statusCode: res.statusCode };
  } catch (err: unknown) {
    const statusCode =
      typeof err === "object" && err !== null && "statusCode" in err
        ? Number((err as { statusCode: unknown }).statusCode)
        : undefined;
    const message =
      err instanceof Error ? err.message : "Lỗi gửi thông báo đẩy Web Push";
    const expired = statusCode === 404 || statusCode === 410;
    return { ok: false, expired, statusCode, error: message };
  }
}
