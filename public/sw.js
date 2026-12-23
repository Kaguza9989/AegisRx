/**
 * AegisRx Service Worker — Nhận Web Push nhắc uống thuốc tiếng Việt
 * và hỗ trợ bấm nhanh "Đã uống" ngay trên thông báo.
 */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      if ("caches" in self) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "Nhắc uống thuốc AegisRx", body: event.data.text() };
  }

  const title = payload.title || "Đã đến giờ uống thuốc — AegisRx";
  const body =
    payload.body || "Mở Sổ thuốc để xem liều dùng và đánh dấu Đã uống.";
  const tag = payload.tag || "aegisrx-medication-reminder";

  const options = {
    body,
    icon: payload.icon || "/icons/icon-192x192.png",
    badge: payload.badge || "/icons/icon-192x192.png",
    tag,
    renotify: true,
    requireInteraction: true,
    vibrate: [150, 80, 150],
    data: {
      url: payload.url || "/",
      shareToken: payload.shareToken || null,
      period: payload.period || null,
      doseDate: payload.doseDate || null,
      actionToken: payload.actionToken || null,
    },
    actions: [
      { action: "mark-taken", title: "Đã uống" },
      { action: "open-pillbox", title: "Mở Sổ thuốc" },
    ],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  const data = event.notification.data || {};
  const targetUrl = data.url || "/";
  event.notification.close();

  const handleAction = async () => {
    if (
      event.action === "mark-taken" &&
      data.shareToken &&
      data.period &&
      data.actionToken
    ) {
      try {
        await fetch(`/api/pillbox/${encodeURIComponent(data.shareToken)}/checkin`, {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            period: data.period,
            dose_date: data.doseDate || undefined,
            taken: true,
            status: "TAKEN",
            source: "PUSH_ACTION",
            action_token: data.actionToken,
          }),
        });
      } catch {
        // Nếu mất mạng thì mở trang Sổ thuốc để người bệnh bấm lại
      }
    }

    const windowClients = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    for (const client of windowClients) {
      if (client.url.includes(targetUrl) && "focus" in client) {
        return client.focus();
      }
    }
    if (self.clients.openWindow) {
      return self.clients.openWindow(targetUrl);
    }
  };

  event.waitUntil(handleAction());
});
