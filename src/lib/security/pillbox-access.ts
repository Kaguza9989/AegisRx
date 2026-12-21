import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

import type { DosePeriod } from "@/lib/prescription-meta";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const DEMO_PATIENT_NAMES = new Set([
  "nguyễn văn hòa",
  "trần văn minh",
  "phạm thu hà",
  "bé lê gia bảo",
]);

export function isDemoPatientName(fullName: string | null | undefined): boolean {
  if (!fullName) return false;
  return DEMO_PATIENT_NAMES.has(fullName.trim().toLowerCase());
}

function getSigningSecret(): string {
  return (
    process.env.VAPID_PRIVATE_KEY ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "aegisrx-fallback-dev-secret"
  );
}

/**
 * Tạo token ký HMAC-SHA256 cho nút bấm nhanh "Đã uống" trong thông báo Web Push.
 * Hết hạn sau 24 giờ và chỉ hợp lệ cho đúng (shareToken, doseDate, period).
 */
export function createPushActionToken(
  shareToken: string,
  doseDate: string,
  period: DosePeriod,
  expiresAtMs?: number,
): string {
  const exp = expiresAtMs ?? Date.now() + 24 * 60 * 60 * 1000;
  const payload = `${shareToken}|${doseDate}|${period}|${exp}`;
  const sig = createHmac("sha256", getSigningSecret())
    .update(payload, "utf8")
    .digest("hex");
  return `${exp}.${sig}`;
}

export function verifyPushActionToken(
  token: string | null | undefined,
  shareToken: string,
  doseDate: string,
  period: DosePeriod,
  nowMs = Date.now(),
): boolean {
  if (!token || typeof token !== "string") return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;
  const expStr = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < nowMs) return false;
  if (!/^[0-9a-f]{64}$/i.test(sigHex)) return false;

  const expectedPayload = `${shareToken}|${doseDate}|${period}|${exp}`;
  const expectedSig = createHmac("sha256", getSigningSecret())
    .update(expectedPayload, "utf8")
    .digest("hex");

  const a = Buffer.from(sigHex, "hex");
  const b = Buffer.from(expectedSig, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface PillboxAccessResult {
  authorized: boolean;
  via: "COOKIE" | "CLINIC_OWNER" | "PUSH_ACTION" | "NONE";
  prescription: {
    id: string;
    clinic_id: string;
    patient_id: string;
    status: "DRAFT" | "DISPENSED" | "CANCELLED";
  } | null;
}

/**
 * Kiểm tra chặt quyền truy cập Sổ thuốc `/p/[shareToken]` và các API liên quan.
 * Chặn triệt để việc người bệnh A mở cookie của mình để xem/ghi đơn thuốc của người bệnh B.
 */
export async function verifyPillboxAccess(
  shareToken: string,
  options?: {
    actionToken?: string | null;
    doseDate?: string | null;
    period?: DosePeriod | null;
  },
): Promise<PillboxAccessResult> {
  if (!shareToken || shareToken.trim().length < 8) {
    return { authorized: false, via: "NONE", prescription: null };
  }
  const cleanToken = shareToken.trim();

  const admin = createAdminClient();
  const { data: rx } = await admin
    .from("prescriptions")
    .select("id, clinic_id, patient_id, status")
    .eq("share_token", cleanToken)
    .maybeSingle<{
      id: string;
      clinic_id: string;
      patient_id: string;
      status: "DRAFT" | "DISPENSED" | "CANCELLED";
    }>();

  if (!rx) {
    return { authorized: false, via: "NONE", prescription: null };
  }

  // 1. Kiểm tra action_token ký HMAC từ thông báo Web Push (nếu có)
  if (options?.actionToken && options?.doseDate && options?.period) {
    if (
      verifyPushActionToken(
        options.actionToken,
        cleanToken,
        options.doseDate,
        options.period,
      )
    ) {
      return { authorized: true, via: "PUSH_ACTION", prescription: rx };
    }
  }

  // 2. Kiểm tra cookie mở khóa của ĐÚNG shareToken này
  const cookieStore = await cookies();
  if (cookieStore.get(`agx_pb_${cleanToken}`)?.value === "1") {
    return { authorized: true, via: "COOKIE", prescription: rx };
  }

  // 3. Kiểm tra nếu là bác sĩ / chủ phòng khám sở hữu đơn này đang đăng nhập
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: clinic } = await admin
        .from("clinics")
        .select("id")
        .eq("id", rx.clinic_id)
        .eq("owner_id", user.id)
        .maybeSingle<{ id: string }>();
      if (clinic) {
        return { authorized: true, via: "CLINIC_OWNER", prescription: rx };
      }
    }
  } catch {
    // Bỏ qua lỗi đọc session và từ chối truy cập
  }

  return { authorized: false, via: "NONE", prescription: rx };
}
