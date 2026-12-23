import { NextResponse } from "next/server";
import { z } from "zod";

import {
  evaluateCdssAssist,
  type RecentLabRecord,
} from "@/lib/clinical/cdss-assist";
import { getClinicSessionContext, getVietnamTodayInfo } from "@/lib/db-server";
import { buildHomeVital, type HomeVital } from "@/lib/home-vitals-shared";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type Patient,
  type Prescription,
} from "@/lib/types";

const evaluateCdssSchema = z.object({
  patientId: z.string().uuid("Mã bệnh nhân không hợp lệ"),
  diagnosisNote: z.string().trim().max(500).default(""),
  symptomNote: z.string().trim().max(600).default(""),
  plannedLabCodes: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  recentLabs: z
    .array(
      z.object({
        labCode: z.string().trim().min(1).max(40),
        daysAgo: z.number().int().min(0).max(365),
        recordedSource: z
          .string()
          .trim()
          .max(120)
          .default("Kết quả cận lâm sàng đợt khám trước"),
      }),
    )
    .max(20)
    .default([]),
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
      { error: "Dữ liệu yêu cầu không đúng định dạng JSON." },
      { status: 400 },
    );
  }

  const parsed = evaluateCdssSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu CDSS chưa hợp lệ." },
      { status: 400 },
    );
  }

  const { patientId, diagnosisNote, symptomNote, plannedLabCodes, recentLabs } =
    parsed.data;

  const [patientRes, rxRes, vitalsRes, prevAuditRes] = await Promise.all([
    ctx.db
      .from("patients")
      .select(
        "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
      )
      .eq("clinic_id", ctx.clinic.id)
      .eq("id", patientId)
      .maybeSingle<Patient>(),
    ctx.db
      .from("prescriptions")
      .select(PRESCRIPTION_PUBLIC_COLUMNS)
      .eq("clinic_id", ctx.clinic.id)
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
      .limit(5),
    ctx.db
      .from("patient_home_vitals")
      .select(
        "id, kind, systolic, diastolic, glucose_mmol, note, measured_at",
      )
      .eq("clinic_id", ctx.clinic.id)
      .eq("patient_id", patientId)
      .order("measured_at", { ascending: false })
      .limit(6),
    ctx.db
      .from("audit_logs")
      .select("payload, created_at")
      .eq("clinic_id", ctx.clinic.id)
      .eq("entity_id", patientId)
      .eq("action", "CDSS_TRIAGE_REVIEW_CONFIRMED")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (patientRes.error || !patientRes.data) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ bệnh nhân thuộc phòng khám." },
      { status: 404 },
    );
  }

  const vitals: HomeVital[] = (
    (vitalsRes.data ?? []) as Array<{
      id: string;
      kind: "BLOOD_PRESSURE" | "BLOOD_SUGAR";
      systolic: number | null;
      diastolic: number | null;
      glucose_mmol: number | null;
      note: string | null;
      measured_at: string;
    }>
  ).map((v) =>
    buildHomeVital({
      id: v.id,
      kind: v.kind,
      systolic: v.systolic,
      diastolic: v.diastolic,
      glucose_mmol: v.glucose_mmol !== null ? Number(v.glucose_mmol) : null,
      note: v.note,
      measured_at: v.measured_at,
      source: "server",
    }),
  );

  // Gom lịch sử xét nghiệm đã được xác nhận trong các lần khám trước từ audit_logs
  const mergedRecentLabs: RecentLabRecord[] = [...recentLabs];
  const nowMs = Date.now();
  for (const row of (prevAuditRes.data ?? []) as Array<{
    payload: Record<string, unknown> | null;
    created_at: string;
  }>) {
    const approvedLabs = row.payload?.approved_labs;
    if (!Array.isArray(approvedLabs)) continue;
    const daysAgo = Math.max(
      0,
      Math.round((nowMs - Date.parse(row.created_at)) / (1000 * 60 * 60 * 24)),
    );
    for (const code of approvedLabs) {
      if (typeof code === "string" && code.trim()) {
        mergedRecentLabs.push({
          labCode: code.trim().toUpperCase(),
          daysAgo,
          recordedSource: "Đã chỉ định & xác nhận trong phiên khám trước",
        });
      }
    }
  }

  const { currentYear } = getVietnamTodayInfo();
  const report = evaluateCdssAssist({
    patient: patientRes.data,
    diagnosisNote,
    symptomNote,
    plannedLabCodes,
    recentLabs: mergedRecentLabs,
    recentPrescriptions: (rxRes.data ?? []) as Prescription[],
    recentVitals: vitals,
    currentYear,
  });

  return NextResponse.json({ ok: true, report });
}
