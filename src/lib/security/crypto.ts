import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { AuditLog, Json } from "@/lib/types";

export const AUDIT_GENESIS_HASH = "GENESIS";
export const API_KEY_PREFIX = "agx_live_";

/** Băm SHA-256, trả về chuỗi hex 64 ký tự. */
export function hashSha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Sinh API key mới dạng `agx_live_<32 hex>`.
 * - `rawKey`   : chỉ hiển thị cho người dùng MỘT lần, không lưu DB.
 * - `keyPrefix`: phần đầu để nhận diện trên giao diện (lưu DB).
 * - `keyHash`  : SHA-256 của rawKey (lưu DB, không gửi ra client).
 */
export function generateApiKey(): {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const secret = randomBytes(16).toString("hex"); // 32 ký tự hex
  const rawKey = `${API_KEY_PREFIX}${secret}`;
  const keyPrefix = rawKey.slice(0, API_KEY_PREFIX.length + 8);
  const keyHash = hashSha256(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

/** Công thức băm chuỗi audit — dùng chung cho ghi và kiểm tra toàn vẹn. */
export function computeAuditRecordHash(
  prevHash: string,
  payload: Json,
  timestamp: string,
): string {
  return hashSha256(`${prevHash}|${JSON.stringify(payload)}|${timestamp}`);
}

/**
 * Ghi một bản ghi vào `audit_logs` theo chuỗi băm SHA-256.
 * prev_hash = record_hash mới nhất của clinic (hoặc 'GENESIS').
 * record_hash = sha256(prev_hash + '|' + JSON.stringify(payload) + '|' + timestamp).
 * `created_at` được ghi đúng bằng `timestamp` để có thể kiểm chứng lại chuỗi.
 */
export async function appendAuditLog(
  clinicId: string,
  actorLabel: string,
  action: string,
  entityType: string,
  entityId: string | null,
  payload: Json,
): Promise<AuditLog> {
  const supabase = hasServiceRoleKey()
    ? createAdminClient()
    : await createClient();

  const { data: latest, error: latestError } = await supabase
    .from("audit_logs")
    .select("record_hash")
    .eq("clinic_id", clinicId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle<{ record_hash: string }>();

  if (latestError) {
    throw new Error(`Không đọc được nhật ký audit: ${latestError.message}`);
  }

  const prevHash = latest?.record_hash ?? AUDIT_GENESIS_HASH;
  const timestamp = new Date().toISOString();
  const recordHash = computeAuditRecordHash(prevHash, payload, timestamp);

  const { data, error } = await supabase
    .from("audit_logs")
    .insert({
      clinic_id: clinicId,
      actor_label: actorLabel,
      action,
      entity_type: entityType,
      entity_id: entityId,
      payload,
      prev_hash: prevHash,
      record_hash: recordHash,
      created_at: timestamp,
    })
    .select(
      "id, clinic_id, actor_label, action, entity_type, entity_id, payload, prev_hash, record_hash, created_at",
    )
    .single<AuditLog>();

  if (error || !data) {
    throw new Error(
      `Không ghi được nhật ký audit: ${error?.message ?? "không có dữ liệu trả về"}`,
    );
  }

  return data;
}
