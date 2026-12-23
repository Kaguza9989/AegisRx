import { NextResponse } from "next/server";
import { z } from "zod";

import {
  processIotTelemetryStream,
  type IotMetricType,
} from "@/lib/clinical/iot-noise-filter";
import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";

const iotSampleSchema = z.object({
  id: z.string().trim().min(1).max(60),
  timestamp: z.string().trim().min(1).max(60),
  timeLabel: z.string().trim().min(1).max(20),
  primaryValue: z.number().finite(),
  secondaryValue: z.number().finite().nullable().optional(),
  signalQuality: z.number().min(0).max(100),
  motionDetected: z.boolean().optional(),
});

const ingestIotSchema = z.object({
  patientId: z.string().uuid("Mã bệnh nhân không hợp lệ"),
  deviceName: z.string().trim().min(2).max(120),
  metric: z.enum(["HEART_RATE", "BLOOD_PRESSURE", "BLOOD_GLUCOSE"]),
  samples: z.array(iotSampleSchema).min(2).max(120),
  persistToPatientVitals: z.boolean().default(true),
});

export async function POST(request: Request) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu luồng IoT không đúng định dạng JSON." },
      { status: 400 },
    );
  }

  const parsed = ingestIotSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu IoT không hợp lệ." },
      { status: 400 },
    );
  }

  const { patientId, deviceName, metric, samples, persistToPatientVitals } =
    parsed.data;

  const { data: ownedPatient } = await ctx.db
    .from("patients")
    .select("id")
    .eq("clinic_id", ctx.clinic.id)
    .eq("id", patientId)
    .maybeSingle<{ id: string }>();

  if (!ownedPatient) {
    return NextResponse.json(
      { error: "Không tìm thấy bệnh nhân thuộc phòng khám này." },
      { status: 404 },
    );
  }

  const summary = processIotTelemetryStream(metric as IotMetricType, samples);

  let savedVitalId: string | null = null;

  // Nếu là Huyết áp hoặc Đường huyết và đã qua lọc nhiễu hợp lệ -> đồng bộ vào patient_home_vitals
  if (
    persistToPatientVitals &&
    summary.latestFilteredPrimary !== null &&
    (metric === "BLOOD_PRESSURE" || metric === "BLOOD_GLUCOSE")
  ) {
    const { data: latestRx } = await ctx.db
      .from("prescriptions")
      .select("id, share_token")
      .eq("clinic_id", ctx.clinic.id)
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ id: string; share_token: string | null }>();

    if (latestRx && latestRx.share_token) {
      if (metric === "BLOOD_PRESSURE") {
        const { data: insertedVital } = await ctx.db
          .from("patient_home_vitals")
          .insert({
            prescription_id: latestRx.id,
            patient_id: patientId,
            clinic_id: ctx.clinic.id,
            share_token: latestRx.share_token,
            kind: "BLOOD_PRESSURE",
            systolic: Math.round(summary.latestFilteredPrimary),
            diastolic: Math.round(summary.latestFilteredSecondary ?? 80),
            level: summary.overallStatus,
            note: `[IoT đã lọc nhiễu · ${deviceName}] Đã chặn ${summary.falseAlarmsSuppressed} báo động giả`,
          })
          .select("id")
          .maybeSingle<{ id: string }>();

        savedVitalId = insertedVital?.id ?? null;
      } else {
        const { data: insertedVital } = await ctx.db
          .from("patient_home_vitals")
          .insert({
            prescription_id: latestRx.id,
            patient_id: patientId,
            clinic_id: ctx.clinic.id,
            share_token: latestRx.share_token,
            kind: "BLOOD_SUGAR",
            glucose_mmol: summary.latestFilteredPrimary,
            level: summary.overallStatus,
            note: `[CGM IoT đã lọc nhiễu · ${deviceName}] Đã chặn ${summary.falseAlarmsSuppressed} báo động giả`,
          })
          .select("id")
          .maybeSingle<{ id: string }>();

        savedVitalId = insertedVital?.id ?? null;
      }
    }
  }

  let recordHash: string | null = null;
  try {
    const audit = await appendAuditLog(
      ctx.clinic.id,
      ctx.userEmail,
      "IOT_TELEMETRY_FILTERED_SYNC",
      "patients",
      patientId,
      {
        device_name: deviceName,
        metric,
        total_samples: summary.totalSamples,
        artifacts_rejected: summary.artifactsRejected,
        false_alarms_suppressed: summary.falseAlarmsSuppressed,
        verified_alerts_count: summary.verifiedAlertsCount,
        latest_filtered_primary: summary.latestFilteredPrimary,
        latest_filtered_secondary: summary.latestFilteredSecondary,
        overall_status: summary.overallStatus,
        saved_home_vital_id: savedVitalId,
      },
    );
    recordHash = audit.record_hash;
  } catch {
    // ignore
  }

  return NextResponse.json({
    ok: true,
    summary,
    saved_home_vital_id: savedVitalId,
    audit_record_hash: recordHash,
  });
}
