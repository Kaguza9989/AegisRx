import { NextResponse } from "next/server";
import { z } from "zod";

import { persistHomeVital } from "@/lib/home-vitals";
import { verifyPillboxAccess } from "@/lib/security/pillbox-access";
import { createAdminClient } from "@/lib/supabase/admin";

const vitalSchema = z
  .object({
    kind: z.enum(["BLOOD_PRESSURE", "BLOOD_SUGAR"]),
    systolic: z.number().int().min(50).max(300).optional(),
    diastolic: z.number().int().min(30).max(200).optional(),
    glucose_mmol: z.number().min(0.5).max(50).optional(),
    note: z.string().trim().max(120).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "BLOOD_PRESSURE") {
      if (v.systolic === undefined || v.diastolic === undefined) {
        ctx.addIssue({
          code: "custom",
          message: "Vui lòng nhập đủ số huyết áp tâm thu và tâm trương.",
        });
      } else if (v.systolic <= v.diastolic) {
        ctx.addIssue({
          code: "custom",
          message: "Số huyết áp trên (tâm thu) phải lớn hơn số dưới (tâm trương).",
        });
      }
    } else if (v.glucose_mmol === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "Vui lòng nhập chỉ số đường huyết.",
      });
    }
  });

export async function POST(
  request: Request,
  context: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await context.params;
  if (!shareToken || shareToken.length < 8) {
    return NextResponse.json(
      { error: "Đường dẫn sổ thuốc không hợp lệ." },
      { status: 400 },
    );
  }

  const access = await verifyPillboxAccess(shareToken);
  if (!access.prescription) {
    return NextResponse.json(
      { error: "Không tìm thấy sổ thuốc." },
      { status: 404 },
    );
  }
  if (!access.authorized) {
    return NextResponse.json(
      { error: "Vui lòng xác nhận đúng người nhà trước khi ghi chỉ số." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 },
    );
  }

  const parsed = vitalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Số đo chưa hợp lệ, vui lòng kiểm tra lại.",
      },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { data: rx, error: rxErr } = await admin
    .from("prescriptions")
    .select("id, clinic_id, patient_id")
    .eq("share_token", shareToken)
    .maybeSingle<{ id: string; clinic_id: string; patient_id: string }>();

  if (rxErr || !rx) {
    return NextResponse.json(
      { error: "Không tìm thấy sổ thuốc." },
      { status: 404 },
    );
  }

  try {
    const { vital, storage } = await persistHomeVital(
      admin,
      {
        prescriptionId: rx.id,
        patientId: rx.patient_id,
        clinicId: rx.clinic_id,
        shareToken,
      },
      parsed.data,
    );
    return NextResponse.json({ vital, storage }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Chưa lưu được chỉ số. Vui lòng thử lại sau." },
      { status: 500 },
    );
  }
}
