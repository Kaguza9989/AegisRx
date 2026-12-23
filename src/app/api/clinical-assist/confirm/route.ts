import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext } from "@/lib/db-server";
import { appendAuditLog } from "@/lib/security/crypto";

const confirmCdssSchema = z.object({
  patientId: z.string().uuid("Mã bệnh nhân không hợp lệ"),
  clinicianName: z
    .string()
    .trim()
    .min(2, "Vui lòng nhập họ tên bác sĩ / nhân viên y tế xác nhận")
    .max(120),
  clinicianLicense: z.string().trim().max(80).default(""),
  decision: z.enum(["APPROVED", "MODIFIED", "OVERRIDDEN"]),
  triageLevel: z.enum(["EMERGENCY", "URGENT", "ROUTINE"]),
  approvedLabs: z.array(z.string().trim().max(40)).max(20).default([]),
  removedDuplicateLabs: z.array(z.string().trim().max(40)).max(20).default([]),
  checkedQuestionIds: z.array(z.string().trim().max(60)).max(20).default([]),
  clinicianNote: z.string().trim().max(600).default(""),
  sourcesSnapshot: z.array(z.string().trim().max(240)).max(25).default([]),
  reasoningSummary: z.string().trim().max(1000).default(""),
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
      { error: "Dữ liệu xác nhận không đúng định dạng JSON." },
      { status: 400 },
    );
  }

  const parsed = confirmCdssSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dữ liệu xác nhận chưa hợp lệ." },
      { status: 400 },
    );
  }

  const d = parsed.data;

  const { data: ownedPatient } = await ctx.db
    .from("patients")
    .select("id")
    .eq("clinic_id", ctx.clinic.id)
    .eq("id", d.patientId)
    .maybeSingle<{ id: string }>();

  if (!ownedPatient) {
    return NextResponse.json(
      { error: "Không tìm thấy bệnh nhân thuộc phòng khám này." },
      { status: 404 },
    );
  }

  try {
    const auditEntry = await appendAuditLog(
      ctx.clinic.id,
      `${d.clinicianName}${d.clinicianLicense ? ` (${d.clinicianLicense})` : ""} <${ctx.userEmail}>`,
      "CDSS_TRIAGE_REVIEW_CONFIRMED",
      "patients",
      d.patientId,
      {
        clinician_name: d.clinicianName,
        clinician_license: d.clinicianLicense || null,
        decision: d.decision,
        triage_level: d.triageLevel,
        approved_labs: d.approvedLabs,
        removed_duplicate_labs: d.removedDuplicateLabs,
        checked_question_ids: d.checkedQuestionIds,
        clinician_note: d.clinicianNote || null,
        reasoning_summary: d.reasoningSummary,
        evidence_sources: d.sourcesSnapshot,
        human_verified: true,
      },
    );

    return NextResponse.json({
      ok: true,
      audit_id: auditEntry.id,
      record_hash: auditEntry.record_hash,
      confirmed_at: auditEntry.created_at,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Không thể ghi vết xác nhận vào nhật ký SHA-256.",
      },
      { status: 500 },
    );
  }
}
