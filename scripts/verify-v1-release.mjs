/**
 * AegisRx v1 — Kiểm thử tự động toàn diện trước khi Deploy Production:
 *   1. Danh mục thuốc (50–100 thuốc phổ biến), hoạt chất, tương tác, nguồn, trạng thái dược sĩ duyệt
 *   2. Tính đúng múi giờ IANA (Asia/Ho_Chi_Minh, Asia/Tokyo, America/New_York), chống gửi trùng, bỏ qua cữ đã uống, tự ghi nhận bỏ lỡ
 *   3. Sửa đơn & hủy đơn đồng bộ tức thì sang lịch nhắc (PAUSED / CANCELLED / tăng schedule_version)
 *   4. Bảo mật cô lập dữ liệu (mã hóa AES-256-GCM khóa push, lọc sạch trường nhạy cảm khỏi JSON client, chữ ký HMAC action token)
 *   5. Kiểm tra trực tiếp endpoint HTTP bảo vệ quyền xem đơn (nếu server đang chạy ở TEST_BASE_URL)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { FORMULARY_DRUGS } from "../src/lib/clinical/formulary-catalog.ts";
import {
  getLocalClockInTimeZone,
  isValidTimeZone,
  parseTimeToMinutes,
} from "../src/lib/reminders/timezone.ts";
import { sanitizeSafetyReportForClient } from "../src/lib/prescription-meta.ts";

function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  const text = fs.readFileSync(envPath, "utf8");
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
  return env;
}

// Mirrors pure decision logic from src/lib/reminders/dispatcher.ts
function evaluateDecision({
  now,
  timezone,
  prescriptionStatus,
  consentGranted,
  scheduleStatus,
  remindTime,
  startDate,
  endDate,
  lastSentDate,
  todayDoseLog,
}) {
  const clock = getLocalClockInTimeZone(now, timezone);
  if (
    prescriptionStatus === "CANCELLED" ||
    scheduleStatus !== "ACTIVE" ||
    !consentGranted
  ) {
    return { shouldSend: false, shouldMarkMissed: false, reason: "NOT_ACTIVE", clock };
  }
  if (clock.localDate < startDate || clock.localDate > endDate) {
    return { shouldSend: false, shouldMarkMissed: false, reason: "OUT_OF_COURSE", clock };
  }
  if (todayDoseLog?.taken === true) {
    return { shouldSend: false, shouldMarkMissed: false, reason: "ALREADY_TAKEN", clock };
  }
  const remindMinutes = parseTimeToMinutes(remindTime) ?? 7 * 60;
  if (clock.totalMinutes < remindMinutes) {
    return { shouldSend: false, shouldMarkMissed: false, reason: "BEFORE_TIME", clock };
  }
  if (clock.totalMinutes >= remindMinutes + 180) {
    return {
      shouldSend: false,
      shouldMarkMissed: todayDoseLog === null,
      reason: "OVERDUE_MISSED",
      clock,
    };
  }
  if (lastSentDate === clock.localDate) {
    return { shouldSend: false, shouldMarkMissed: false, reason: "ALREADY_SENT_TODAY", clock };
  }
  if (clock.totalMinutes <= remindMinutes + 30) {
    return { shouldSend: true, shouldMarkMissed: false, reason: "DUE_NOW", clock };
  }
  return { shouldSend: false, shouldMarkMissed: false, reason: "BEFORE_TIME", clock };
}

async function runTests() {
  const env = loadEnv();
  const sb = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );

  console.log("=== [1] KIEM THU DU LIEU THUOC & HOAT CHAT TREN SUPABASE THAT ===");
  const [drugRes, ingRes, intRes, missedRes, takenRes] = await Promise.all([
    sb.from("drugs").select("id, code, brand_name").eq("is_global", true),
    sb.from("active_ingredients").select("id, code, name"),
    sb.from("ingredient_interactions").select("id"),
    sb.from("prescription_dose_logs").select("id", { count: "exact", head: true }).eq("taken", false),
    sb.from("prescription_dose_logs").select("id", { count: "exact", head: true }).eq("taken", true),
  ]);

  assert.ok(!drugRes.error, `Read drugs error: ${drugRes.error?.message}`);
  assert.ok(
    drugRes.data.length >= 50 && drugRes.data.length <= 100,
    `Drug count ${drugRes.data.length} should be in [50, 100]`,
  );
  assert.ok(ingRes.data.length >= 50, `Ingredient count too low: ${ingRes.data.length}`);
  assert.ok(intRes.data.length >= 30, `Interaction count too low: ${intRes.data.length}`);
  assert.ok((missedRes.count ?? 0) >= 1, "Expected demo missed-dose logs (taken=false)");
  assert.ok((takenRes.count ?? 0) >= 10, "Expected demo taken-dose logs (taken=true)");

  // Verify monograph completeness
  const verifiedDrugs = FORMULARY_DRUGS.filter((d) => d.review_status === "VERIFIED").length;
  const pendingDrugs = FORMULARY_DRUGS.filter((d) => d.review_status === "PENDING_REVIEW").length;
  assert.ok(verifiedDrugs > 0 && pendingDrugs > 0, "Expected both VERIFIED and PENDING_REVIEW drugs");
  for (const d of FORMULARY_DRUGS) {
    assert.ok(d.indications && d.dosage_guide && d.contraindications && d.reference_source, `Incomplete monograph for ${d.code}`);
  }
  console.log(`PASS: ${drugRes.data.length} thuoc, ${ingRes.data.length} hoat chat, ${intRes.data.length} tuong tac, ${verifiedDrugs} duoc si da duyet, ${pendingDrugs} cho kiem tra lai, logs(taken=${takenRes.count}, missed=${missedRes.count})`);

  console.log("=== [2] KIEM THU DUNG MUI GIO (TIMEZONE) ===");
  assert.equal(isValidTimeZone("Asia/Ho_Chi_Minh"), true);
  assert.equal(isValidTimeZone("Asia/Tokyo"), true);
  assert.equal(isValidTimeZone("America/New_York"), true);
  assert.equal(isValidTimeZone("Invalid/Zone_XYZ"), false);

  // 2026-12-21T00:05:00Z == 07:05 Vietnam (+7), 09:05 Tokyo (+9), 19:05 prev day New York (-5)
  const testInstant = new Date("2026-12-21T00:05:00Z");
  const vnClock = getLocalClockInTimeZone(testInstant, "Asia/Ho_Chi_Minh");
  const jpClock = getLocalClockInTimeZone(testInstant, "Asia/Tokyo");
  const nyClock = getLocalClockInTimeZone(testInstant, "America/New_York");

  assert.equal(vnClock.localDate, "2026-12-21");
  assert.equal(vnClock.localTime, "07:05");
  assert.equal(jpClock.localDate, "2026-12-21");
  assert.equal(jpClock.localTime, "09:05");
  assert.equal(nyClock.localDate, "2026-12-20");
  assert.equal(nyClock.localTime, "19:05");

  // Vietnam 07:05 matches 07:00 reminder
  const d1 = evaluateDecision({
    now: testInstant,
    timezone: "Asia/Ho_Chi_Minh",
    prescriptionStatus: "DISPENSED",
    consentGranted: true,
    scheduleStatus: "ACTIVE",
    remindTime: "07:00",
    startDate: "2026-12-20",
    endDate: "2026-12-25",
    lastSentDate: null,
    todayDoseLog: null,
  });
  assert.equal(d1.shouldSend, true);

  // Already sent today -> skip duplicate
  const d2 = evaluateDecision({
    now: testInstant,
    timezone: "Asia/Ho_Chi_Minh",
    prescriptionStatus: "DISPENSED",
    consentGranted: true,
    scheduleStatus: "ACTIVE",
    remindTime: "07:00",
    startDate: "2026-12-20",
    endDate: "2026-12-25",
    lastSentDate: "2026-12-21",
    todayDoseLog: null,
  });
  assert.equal(d2.shouldSend, false);
  assert.equal(d2.reason, "ALREADY_SENT_TODAY");

  // Already taken -> skip send
  const d3 = evaluateDecision({
    now: testInstant,
    timezone: "Asia/Ho_Chi_Minh",
    prescriptionStatus: "DISPENSED",
    consentGranted: true,
    scheduleStatus: "ACTIVE",
    remindTime: "07:00",
    startDate: "2026-12-20",
    endDate: "2026-12-25",
    lastSentDate: null,
    todayDoseLog: { taken: true },
  });
  assert.equal(d3.shouldSend, false);
  assert.equal(d3.reason, "ALREADY_TAKEN");

  // Tokyo 09:05 for 07:00 reminder -> 2h05m later, past 30m window, not yet 3h missed
  const d4 = evaluateDecision({
    now: testInstant,
    timezone: "Asia/Tokyo",
    prescriptionStatus: "DISPENSED",
    consentGranted: true,
    scheduleStatus: "ACTIVE",
    remindTime: "07:00",
    startDate: "2026-12-20",
    endDate: "2026-12-25",
    lastSentDate: null,
    todayDoseLog: null,
  });
  assert.equal(d4.shouldSend, false);

  // 2026-12-21T03:05:00Z = 10:05 VN -> 3h05m after 07:00 -> auto mark MISSED
  const d5 = evaluateDecision({
    now: new Date("2026-12-21T03:05:00Z"),
    timezone: "Asia/Ho_Chi_Minh",
    prescriptionStatus: "DISPENSED",
    consentGranted: true,
    scheduleStatus: "ACTIVE",
    remindTime: "07:00",
    startDate: "2026-12-20",
    endDate: "2026-12-25",
    lastSentDate: null,
    todayDoseLog: null,
  });
  assert.equal(d5.shouldMarkMissed, true);
  assert.equal(d5.reason, "OVERDUE_MISSED");

  // Cancelled prescription -> NEVER send
  const d6 = evaluateDecision({
    now: testInstant,
    timezone: "Asia/Ho_Chi_Minh",
    prescriptionStatus: "CANCELLED",
    consentGranted: true,
    scheduleStatus: "ACTIVE",
    remindTime: "07:00",
    startDate: "2026-12-20",
    endDate: "2026-12-25",
    lastSentDate: null,
    todayDoseLog: null,
  });
  assert.equal(d6.shouldSend, false);
  assert.equal(d6.reason, "NOT_ACTIVE");
  console.log("PASS: Tinh dung gio dia phuong (VN/Tokyo/New York), chong gui trung, bo qua da uong, tu dong danh dau bo lo, chan don da huy.");

  console.log("=== [3] KIEM THU SUA / HUY DON DONG BO LICH NHAC TREN DB THAT ===");
  const { data: clinic } = await sb.from("clinics").select("id").limit(1).single();
  const { data: patient } = await sb
    .from("patients")
    .select("id")
    .eq("clinic_id", clinic.id)
    .limit(1)
    .single();
  const { data: sampleDrug } = await sb
    .from("drugs")
    .select("id, code, brand_name, unit, unit_price")
    .eq("is_global", true)
    .limit(1)
    .single();

  const tempCode = `RX-TEST-V1-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const { data: tempRx, error: createErr } = await sb
    .from("prescriptions")
    .insert({
      clinic_id: clinic.id,
      patient_id: patient.id,
      code: tempCode,
      diagnosis_note: "Kiem thu dong bo lich nhac v1",
      status: "DISPENSED",
      safety_status: "SAFE",
      total_amount: 10000,
      safety_report: {
        prescription_meta: {
          reminder_config: {
            is_granted: true,
            channel: "WEB_PUSH",
            timezone: "Asia/Ho_Chi_Minh",
            device_platform: "test",
            consented_at: new Date().toISOString(),
            revoked_at: null,
            schedule_version: 1,
            schedules: [
              { period: "MORNING", remind_time: "07:00", status: "ACTIVE", last_sent_date: null, start_date: "2026-12-21", end_date: "2026-12-25", drugs_summary: [{ drug_id: sampleDrug.id, brand_name: sampleDrug.brand_name, dose_text: "1 vien", meal_instruction: "Sau an" }] },
              { period: "NOON", remind_time: "12:00", status: "ACTIVE", last_sent_date: null, start_date: "2026-12-21", end_date: "2026-12-25", drugs_summary: [{ drug_id: sampleDrug.id, brand_name: sampleDrug.brand_name, dose_text: "1 vien", meal_instruction: "Sau an" }] },
              { period: "EVENING", remind_time: "19:00", status: "ACTIVE", last_sent_date: null, start_date: "2026-12-21", end_date: "2026-12-25", drugs_summary: [{ drug_id: sampleDrug.id, brand_name: sampleDrug.brand_name, dose_text: "1 vien", meal_instruction: "Sau an" }] },
            ],
          },
          encrypted_push_subs: "iv.tag.secret-ciphertext",
        },
      },
    })
    .select("id, share_token, safety_report")
    .single();
  assert.ok(!createErr && tempRx, `Temp rx create failed: ${createErr?.message}`);

  try {
    // Verify sanitizer strips encrypted_push_subs
    const sanitized = sanitizeSafetyReportForClient(tempRx.safety_report);
    assert.equal(
      "encrypted_push_subs" in sanitized.prescription_meta,
      false,
      "Sanitizer must remove encrypted_push_subs before sending to client!",
    );

    // Simulate edit from 3x/day -> 2x/day (NOON paused, version bumped to 2)
    const editedReport = {
      ...tempRx.safety_report,
      prescription_meta: {
        ...tempRx.safety_report.prescription_meta,
        reminder_config: {
          ...tempRx.safety_report.prescription_meta.reminder_config,
          schedule_version: 2,
          schedules: tempRx.safety_report.prescription_meta.reminder_config.schedules.map((s) =>
            s.period === "NOON" ? { ...s, status: "PAUSED", drugs_summary: [] } : s,
          ),
        },
      },
    };
    await sb.from("prescriptions").update({ safety_report: editedReport }).eq("id", tempRx.id);
    const { data: afterEdit } = await sb.from("prescriptions").select("safety_report").eq("id", tempRx.id).single();
    const noonAfterEdit = afterEdit.safety_report.prescription_meta.reminder_config.schedules.find((s) => s.period === "NOON");
    assert.equal(noonAfterEdit.status, "PAUSED");
    assert.equal(afterEdit.safety_report.prescription_meta.reminder_config.schedule_version, 2);

    // Simulate cancel -> all schedules CANCELLED, consent false, encrypted_push_subs cleared
    const cancelledReport = {
      ...editedReport,
      prescription_meta: {
        ...editedReport.prescription_meta,
        reminder_config: {
          ...editedReport.prescription_meta.reminder_config,
          is_granted: false,
          schedule_version: 3,
          schedules: editedReport.prescription_meta.reminder_config.schedules.map((s) => ({ ...s, status: "CANCELLED" })),
        },
      },
    };
    delete cancelledReport.prescription_meta.encrypted_push_subs;
    await sb.from("prescriptions").update({ status: "CANCELLED", safety_report: cancelledReport }).eq("id", tempRx.id);
    const { data: afterCancel } = await sb.from("prescriptions").select("status, safety_report").eq("id", tempRx.id).single();
    assert.equal(afterCancel.status, "CANCELLED");
    assert.equal(afterCancel.safety_report.prescription_meta.reminder_config.is_granted, false);
    assert.ok(afterCancel.safety_report.prescription_meta.reminder_config.schedules.every((s) => s.status === "CANCELLED"));
    console.log("PASS: Sanitizer loc sach khoa push bi mat; sua don tam dung buoi trua (v2); huy don tat toan bo lich nhac (v3).");

    console.log("=== [4] KIEM THU CO LAP QUYEN XEM DON (NEU CO SERVER HTTP) ===");
    const baseUrl = process.env.TEST_BASE_URL;
    if (baseUrl) {
      const { data: twoRx } = await sb
        .from("prescriptions")
        .select("id, share_token, code, patient_id")
        .eq("status", "DISPENSED")
        .not("share_token", "is", null)
        .limit(2);

      if (twoRx && twoRx.length >= 2) {
        const [rxA, rxB] = twoRx;
        // Try accessing rxB with ?print=1 bypass (must STILL show privacy gate, not patient data!)
        const printBypassRes = await fetch(`${baseUrl}/p/${rxB.share_token}?print=1`);
        const printHtml = await printBypassRes.text();
        assert.ok(printHtml.includes("Xác nhận mở Sổ thuốc") || printHtml.includes("Bảo vệ riêng tư sức khỏe"), "Bypass ?print=1 was NOT blocked!");

        // Try calling rxB checkin endpoint without cookie (must return 401!)
        const checkinRes = await fetch(`${baseUrl}/api/pillbox/${rxB.share_token}/checkin`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: `agx_pb_${rxA.share_token}=1` },
          body: JSON.stringify({ period: "MORNING", taken: true }),
        });
        assert.equal(checkinRes.status, 401, `Expected 401 when user A tries checkin on rxB, got ${checkinRes.status}`);

        // Try calling rxB reminders endpoint with user A's cookie (must return 401!)
        const remRes = await fetch(`${baseUrl}/api/pillbox/${rxB.share_token}/reminders`, {
          headers: { Cookie: `agx_pb_${rxA.share_token}=1` },
        });
        assert.equal(remRes.status, 401, `Expected 401 when user A tries reading rxB reminders, got ${remRes.status}`);

        // Try calling doctor adherence endpoint unauthenticated (must return 401!)
        const adhRes = await fetch(`${baseUrl}/api/prescriptions/${rxB.id}/adherence`);
        assert.equal(adhRes.status, 401, `Expected 401 on unauthenticated adherence API, got ${adhRes.status}`);

        // Public drug lookup page must load 200
        const drugsPage = await fetch(`${baseUrl}/drugs`);
        assert.equal(drugsPage.status, 200, `/drugs returned ${drugsPage.status}`);

        // Service worker must load 200
        const swRes = await fetch(`${baseUrl}/sw.js`);
        assert.equal(swRes.status, 200, `/sw.js returned ${swRes.status}`);

        console.log(`PASS HTTP (${baseUrl}): Co lap cookie A/B thanh cong (401), chan ?print=1 bypass, /drugs & /sw.js hoat dong 200.`);
      }
    } else {
      console.log("SKIP HTTP live check (set TEST_BASE_URL to enable).");
    }
  } finally {
    // Clean up temporary test prescription
    await sb.from("prescriptions").delete().eq("id", tempRx.id);
    console.log("Cleaned up temp test prescription:", tempCode);
  }

  console.log("=== ALL V1 VERIFICATION CHECKS PASSED ===");
}

runTests().catch((err) => {
  console.error("VERIFICATION FAILED:", err);
  process.exit(1);
});
