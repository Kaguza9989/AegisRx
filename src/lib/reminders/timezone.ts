/**
 * Tiện ích xử lý múi giờ chuẩn IANA cho hệ thống nhắc uống thuốc.
 * Đảm bảo gửi thông báo và ghi nhật ký uống thuốc đúng giờ địa phương của người bệnh.
 */

export const DEFAULT_REMINDER_TIMEZONE = "Asia/Ho_Chi_Minh";

export const COMMON_TIMEZONES = [
  { value: "Asia/Ho_Chi_Minh", label: "Việt Nam (GMT+7)" },
  { value: "Asia/Bangkok", label: "Thái Lan / Lào / Campuchia (GMT+7)" },
  { value: "Asia/Singapore", label: "Singapore / Malaysia (GMT+8)" },
  { value: "Asia/Tokyo", label: "Nhật Bản / Hàn Quốc (GMT+9)" },
  { value: "Australia/Sydney", label: "Úc — Sydney (GMT+10/+11)" },
  { value: "Europe/London", label: "Anh — London (GMT+0/+1)" },
  { value: "Europe/Paris", label: "Châu Âu — Paris (GMT+1/+2)" },
  { value: "America/New_York", label: "Mỹ — New York (GMT-5/-4)" },
  { value: "America/Los_Angeles", label: "Mỹ — Los Angeles (GMT-8/-7)" },
  { value: "UTC", label: "Giờ quốc tế (UTC)" },
] as const;

export interface LocalClockInfo {
  timeZone: string;
  localDate: string; // YYYY-MM-DD
  localTime: string; // HH:MM
  hour: number;
  minute: number;
  totalMinutes: number;
}

export function isValidTimeZone(tz: string | null | undefined): boolean {
  if (!tz || typeof tz !== "string") return false;
  const trimmed = tz.trim();
  if (!trimmed || trimmed.length > 80) return false;
  try {
    Intl.DateTimeFormat("en-CA", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(tz: string | null | undefined): string {
  if (tz && isValidTimeZone(tz)) {
    return tz.trim();
  }
  return DEFAULT_REMINDER_TIMEZONE;
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function getLocalClockInTimeZone(
  now: Date,
  timeZone: string,
): LocalClockInfo {
  const safeTz = normalizeTimeZone(timeZone);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const year = getPart("year");
  const month = getPart("month");
  const day = getPart("day");
  let hour = Number(getPart("hour"));
  if (hour === 24) hour = 0; // Một số runtime trả "24" cho 00:xx
  const minute = Number(getPart("minute"));

  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");

  return {
    timeZone: safeTz,
    localDate: `${year}-${month}-${day}`,
    localTime: `${hh}:${mm}`,
    hour,
    minute,
    totalMinutes: hour * 60 + minute,
  };
}

export function formatUtcIsoToLocalDate(
  iso: string | null | undefined,
  timeZone: string,
): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return getLocalClockInTimeZone(new Date(ms), timeZone).localDate;
}

export function addDaysToDateString(dateStr: string, delta: number): string {
  const baseMs = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(baseMs)) return dateStr;
  const next = new Date(baseMs);
  next.setUTCDate(next.getUTCDate() + delta);
  return next.toISOString().slice(0, 10);
}
