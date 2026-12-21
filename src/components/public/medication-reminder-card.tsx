"use client";

import { useEffect, useState } from "react";
import {
  AlertOctagon,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Globe2,
  Loader2,
  Send,
  Share,
  Smartphone,
  PlusSquare,
} from "lucide-react";

import type {
  DosePeriod,
  ReminderConfigMeta,
} from "@/lib/prescription-meta";
import { COMMON_TIMEZONES } from "@/lib/reminders/timezone";

interface MedicationReminderCardProps {
  shareToken: string;
  prescriptionStatus: "DRAFT" | "DISPENSED" | "CANCELLED";
  activePeriods: DosePeriod[];
  initialReminderConfig?: ReminderConfigMeta;
  largeText?: boolean;
}

const PERIOD_LABELS: Record<DosePeriod, string> = {
  MORNING: "Buổi sáng",
  NOON: "Buổi trưa",
  EVENING: "Buổi tối",
};

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function MedicationReminderCard({
  shareToken,
  prescriptionStatus,
  activePeriods,
  initialReminderConfig,
  largeText = false,
}: MedicationReminderCardProps) {
  const [consentChecked, setConsentChecked] = useState(
    Boolean(initialReminderConfig?.is_granted),
  );
  const [isGranted, setIsGranted] = useState(
    Boolean(initialReminderConfig?.is_granted) &&
      prescriptionStatus !== "CANCELLED",
  );
  const [timezone, setTimezone] = useState(
    initialReminderConfig?.timezone ?? "Asia/Ho_Chi_Minh",
  );
  const [scheduleVersion, setScheduleVersion] = useState(
    initialReminderConfig?.schedule_version ?? 1,
  );
  const [times, setTimes] = useState<Record<DosePeriod, string>>(() => {
    const map: Record<DosePeriod, string> = {
      MORNING: "07:00",
      NOON: "12:00",
      EVENING: "19:00",
    };
    for (const s of initialReminderConfig?.schedules ?? []) {
      map[s.period] = s.remind_time;
    }
    return map;
  });

  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
  );
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [pushSupported, setPushSupported] = useState(true);

  const [busy, setBusy] = useState(false);
  const [savingTimes, setSavingTimes] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err" | "info";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;

    const ua = window.navigator.userAgent;
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === "MacIntel" &&
        window.navigator.maxTouchPoints > 1);
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean(
        (window.navigator as Navigator & { standalone?: boolean }).standalone,
      );
    const supported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;

    let detectedTz: string | null = null;
    if (!initialReminderConfig?.timezone) {
      try {
        detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
      } catch {
        detectedTz = null;
      }
    }

    // Cập nhật thông tin trình duyệt & đồng bộ cấu hình mới nhất bất đồng bộ
    void (async () => {
      await Promise.resolve();
      if (!active) return;
      setIsIOS(iosDevice);
      setIsStandalone(standalone);
      setPushSupported(supported);
      if (detectedTz) setTimezone(detectedTz);

      try {
        const res = await fetch(`/api/pillbox/${shareToken}/reminders`);
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        if (data.vapid_public_key) {
          setVapidPublicKey(data.vapid_public_key);
        }
        if (data.reminder_config) {
          const cfg = data.reminder_config as ReminderConfigMeta;
          setIsGranted(
            Boolean(cfg.is_granted) && data.prescription_status !== "CANCELLED",
          );
          setConsentChecked(Boolean(cfg.is_granted));
          setTimezone(cfg.timezone);
          setScheduleVersion(cfg.schedule_version);
          const nextTimes: Record<DosePeriod, string> = {
            MORNING: "07:00",
            NOON: "12:00",
            EVENING: "19:00",
          };
          for (const s of cfg.schedules ?? []) {
            nextTimes[s.period] = s.remind_time;
          }
          setTimes(nextTimes);
        }
      } catch {
        // Bỏ qua lỗi nền
      }
    })();

    return () => {
      active = false;
    };
  }, [shareToken, initialReminderConfig?.timezone]);

  const timezoneOptions = COMMON_TIMEZONES.some((t) => t.value === timezone)
    ? COMMON_TIMEZONES
    : [
        { value: timezone, label: `${timezone} (Múi giờ máy)` },
        ...COMMON_TIMEZONES,
      ];

  const handleEnableReminders = async () => {
    if (prescriptionStatus === "CANCELLED") return;
    if (!consentChecked) {
      setFeedback({
        type: "err",
        text: "Vui lòng tích vào ô đồng ý nhận thông báo nhắc uống thuốc trước khi bật.",
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      let serializedSub: {
        endpoint: string;
        keys: { p256dh: string; auth: string };
      } | null = null;

      if (pushSupported && vapidPublicKey) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setFeedback({
            type: "err",
            text: "Trình duyệt chưa cấp quyền thông báo. Vui lòng cho phép thông báo trong cài đặt trình duyệt rồi thử lại.",
          });
          setBusy(false);
          return;
        }

        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        await navigator.serviceWorker.ready;

        let sub = await registration.pushManager.getSubscription();
        if (!sub) {
          sub = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          });
        }
        const jsonSub = sub.toJSON();
        if (jsonSub.endpoint && jsonSub.keys?.p256dh && jsonSub.keys?.auth) {
          serializedSub = {
            endpoint: jsonSub.endpoint,
            keys: {
              p256dh: jsonSub.keys.p256dh,
              auth: jsonSub.keys.auth,
            },
          };
        }
      }

      const res = await fetch(`/api/pillbox/${shareToken}/reminders/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consent: true,
          timezone,
          device_platform: isIOS
            ? isStandalone
              ? "ios-pwa"
              : "ios-safari"
            : "web",
          subscription: serializedSub,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: data.error ?? "Không thể bật nhắc uống thuốc lúc này.",
        });
      } else {
        setIsGranted(true);
        setFeedback({
          type: "ok",
          text: serializedSub
            ? "Đã bật thông báo đẩy Web Push thành công! Hệ thống sẽ nhắc đúng giờ theo múi giờ đã chọn."
            : "Đã lưu lịch nhắc uống thuốc & sự đồng ý. Trên iPhone, hãy thêm trang vào Màn hình chính để nhận thông báo đẩy.",
        });
      }
    } catch {
      setFeedback({
        type: "err",
        text: "Thiết bị chưa hỗ trợ đăng ký đẩy trực tiếp lúc này. Hãy đảm bảo trang chạy trên HTTPS (hoặc mở từ Màn hình chính trên iPhone).",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisableReminders = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      let endpoint: string | undefined;
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe().catch(() => {});
        }
      }
      await fetch(`/api/pillbox/${shareToken}/reminders/subscribe`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(endpoint ? { endpoint } : {}),
      });
      setIsGranted(false);
      setFeedback({
        type: "info",
        text: "Đã tắt thông báo nhắc uống thuốc cho đơn này.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveScheduleTimes = async () => {
    setSavingTimes(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/pillbox/${shareToken}/reminders`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timezone,
          times: {
            MORNING: activePeriods.includes("MORNING")
              ? times.MORNING
              : undefined,
            NOON: activePeriods.includes("NOON") ? times.NOON : undefined,
            EVENING: activePeriods.includes("EVENING")
              ? times.EVENING
              : undefined,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: data.error ?? "Chưa cập nhật được giờ nhắc.",
        });
      } else {
        setScheduleVersion(data.reminder_config?.schedule_version ?? scheduleVersion + 1);
        setFeedback({
          type: "ok",
          text: `Đã lưu giờ nhắc & múi giờ (${timezone}). Phiên bản lịch #${data.reminder_config?.schedule_version ?? scheduleVersion + 1}.`,
        });
      }
    } catch {
      setFeedback({
        type: "err",
        text: "Lỗi kết nối khi lưu giờ nhắc.",
      });
    } finally {
      setSavingTimes(false);
    }
  };

  const handleSendTestPush = async () => {
    setSendingTest(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/pillbox/${shareToken}/reminders/test`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: data.error ?? "Chưa gửi được thông báo thử.",
        });
      } else {
        setFeedback({
          type: "ok",
          text: `Đã gửi thông báo đẩy thử lúc ${data.local_time} (${data.timezone}). Hãy kiểm tra thanh thông báo của thiết bị!`,
        });
      }
    } catch {
      setFeedback({
        type: "err",
        text: "Lỗi mạng khi gửi thông báo thử.",
      });
    } finally {
      setSendingTest(false);
    }
  };

  if (prescriptionStatus === "CANCELLED") {
    return (
      <section className="card border-[#fecaca] bg-critical-bg/60 p-5">
        <div className="flex items-start gap-3">
          <AlertOctagon
            className="mt-0.5 h-5 w-5 shrink-0 text-critical-fg"
            aria-hidden
          />
          <div>
            <h2 className="text-base font-bold text-critical-fg">
              Đơn thuốc đã được bác sĩ hủy
            </h2>
            <p className="mt-1 text-sm text-ink">
              Toàn bộ lịch nhắc uống thuốc và thông báo đẩy của đơn này đã tự
              động tắt để tránh nhắc nhầm. Vui lòng liên hệ phòng khám nếu có
              thắc mắc.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-highlight px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
              isGranted
                ? "border-[#bbf7d0] bg-safe-bg text-safe-fg"
                : "border-border-accent bg-bg text-primary-accessible"
            }`}
          >
            {isGranted ? (
              <Bell className="h-4 w-4" aria-hidden />
            ) : (
              <BellOff className="h-4 w-4" aria-hidden />
            )}
          </span>
          <div>
            <h2
              className={`font-bold text-ink ${
                largeText ? "text-xl" : "text-base"
              }`}
            >
              Nhắc uống thuốc tự động (Web Push)
            </h2>
            <p className="text-xs text-ink-muted">
              Phiên bản lịch #{scheduleVersion} · Tự động cập nhật ngay khi bác
              sĩ sửa hoặc hủy đơn
            </p>
          </div>
        </div>

        <span
          className={`badge ${isGranted ? "badge-safe" : "badge-mild"}`}
        >
          {isGranted ? "Đang bật nhắc giờ" : "Chưa bật thông báo"}
        </span>
      </div>

      <div className="space-y-4 p-5">
        {/* Hướng dẫn đặc biệt cho iPhone / iPad */}
        {isIOS && !isStandalone ? (
          <div className="rounded-lg border border-border-accent bg-surface-highlight p-4 text-xs text-ink">
            <div className="flex items-start gap-2.5">
              <Smartphone
                className="mt-0.5 h-5 w-5 shrink-0 text-primary-accessible"
                aria-hidden
              />
              <div className="space-y-1.5">
                <p className="font-bold text-primary-accessible">
                  Lưu ý quan trọng cho iPhone / iPad (iOS 16.4+)
                </p>
                <p className="leading-5">
                  Trên iPhone, bạn <strong>phải thêm trang web này vào Màn hình chính</strong>{" "}
                  mới nhận được thông báo đẩy Web Push:
                </p>
                <ol className="list-decimal space-y-1 pl-4 leading-5">
                  <li>
                    Bấm nút <strong>Chia sẻ</strong>{" "}
                    <Share className="inline h-3.5 w-3.5 text-primary-accessible" aria-hidden />{" "}
                    ở thanh dưới trình duyệt Safari.
                  </li>
                  <li>
                    Chọn <strong>&ldquo;Thêm vào MH chính&rdquo;</strong>{" "}
                    <PlusSquare className="inline h-3.5 w-3.5 text-primary-accessible" aria-hidden />{" "}
                    rồi bấm <strong>Thêm</strong>.
                  </li>
                  <li>
                    Mở lại biểu tượng <strong>Sổ thuốc</strong> từ Màn hình chính
                    và bấm <strong>Bật nhắc uống thuốc</strong>.
                  </li>
                </ol>
              </div>
            </div>
          </div>
        ) : null}

        {/* Chọn múi giờ & giờ nhắc từng buổi */}
        <div className="grid gap-4 md:grid-cols-12">
          <div className="md:col-span-5">
            <label
              htmlFor="reminder-timezone"
              className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted"
            >
              <Globe2 className="h-3.5 w-3.5 text-primary-accessible" aria-hidden />
              Múi giờ nhắc thuốc
            </label>
            <select
              id="reminder-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-7">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
              <Clock className="h-3.5 w-3.5 text-primary-accessible" aria-hidden />
              Khung giờ nhắc theo các buổi có thuốc
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {activePeriods.map((period) => (
                <label
                  key={period}
                  className="rounded-md border border-border bg-bg-subtle px-2.5 py-2 text-xs"
                >
                  <span className="block font-semibold text-ink">
                    {PERIOD_LABELS[period]}
                  </span>
                  <input
                    type="time"
                    value={times[period]}
                    onChange={(e) =>
                      setTimes((prev) => ({
                        ...prev,
                        [period]: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded border border-border bg-bg px-2 py-1 font-mono text-sm text-ink"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Đồng ý nhận thông báo */}
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-bg-subtle p-3.5 text-xs text-ink">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded accent-primary-accessible"
          />
          <span className="leading-5">
            Tôi <strong>đồng ý nhận thông báo nhắc uống thuốc</strong> qua trình
            duyệt / thiết bị này theo đúng lịch đơn thuốc. Tôi có thể tắt bất kỳ
            lúc nào và hệ thống sẽ tự ngừng nhắc khi đơn bị hủy.
          </span>
        </label>

        {/* Nút thao tác */}
        <div className="flex flex-wrap gap-2.5">
          {!isGranted ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleEnableReminders}
              className="btn-primary text-sm"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Bell className="h-4 w-4" aria-hidden />
              )}
              Bật nhắc uống thuốc (Web Push)
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={savingTimes}
                onClick={handleSaveScheduleTimes}
                className="btn-primary text-sm"
              >
                {savingTimes ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <CheckCircle2 className="h-4 w-4" aria-hidden />
                )}
                Lưu giờ nhắc &amp; múi giờ
              </button>

              <button
                type="button"
                disabled={sendingTest}
                onClick={handleSendTestPush}
                className="btn-outline text-sm"
              >
                {sendingTest ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Send className="h-4 w-4" aria-hidden />
                )}
                Gửi thử thông báo ngay
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleDisableReminders}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#fecaca] bg-critical-bg px-3.5 py-2 text-xs font-semibold text-critical-fg hover:bg-[#fee2e2]"
              >
                <BellOff className="h-3.5 w-3.5" aria-hidden />
                Tắt nhắc
              </button>
            </>
          )}
        </div>

        {/* Ghi chú lộ trình Zalo OA (Bản sau) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-border bg-bg-subtle px-3.5 py-2.5 text-xs text-ink-muted">
          <span>
            <strong>Kênh Zalo OA:</strong> Sẽ mở ở bản sau vì cần đăng ký và
            xét duyệt tài khoản doanh nghiệp Zalo Official Account.
          </span>
          <span className="badge border-border bg-bg text-ink-muted">
            Bản sau
          </span>
        </div>

        {feedback ? (
          <div
            role="status"
            className={`rounded-md border px-3.5 py-2.5 text-xs font-semibold ${
              feedback.type === "ok"
                ? "border-[#bbf7d0] bg-safe-bg text-safe-fg"
                : feedback.type === "err"
                  ? "border-[#fecaca] bg-critical-bg text-critical-fg"
                  : "border-border-accent bg-surface-highlight text-primary-accessible"
            }`}
          >
            {feedback.text}
          </div>
        ) : null}
      </div>
    </section>
  );
}
