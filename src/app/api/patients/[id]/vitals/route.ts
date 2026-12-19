import { NextResponse } from "next/server";
import { z } from "zod";

import { getClinicSessionContext } from "@/lib/db-server";
import { loadPatientHomeVitals } from "@/lib/home-vitals";

const idSchema = z.uuid({ error: "Mã hồ sơ bệnh nhân không hợp lệ" });

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập lại." },
      { status: 401 },
    );
  }
  if (ctx.dbError) {
    return NextResponse.json({ error: ctx.dbError }, { status: 503 });
  }

  const { id } = await context.params;
  const idParsed = idSchema.safeParse(id);
  if (!idParsed.success) {
    return NextResponse.json(
      { error: "Mã hồ sơ bệnh nhân không hợp lệ." },
      { status: 400 },
    );
  }

  const { data: patient, error } = await ctx.db
    .from("patients")
    .select("id, clinic_id")
    .eq("id", idParsed.data)
    .eq("clinic_id", ctx.clinic.id)
    .maybeSingle<{ id: string; clinic_id: string }>();

  if (error) {
    return NextResponse.json(
      { error: "Không thể kiểm tra hồ sơ bệnh nhân." },
      { status: 500 },
    );
  }
  if (!patient) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ bệnh nhân thuộc phòng khám." },
      { status: 404 },
    );
  }

  const vitals = await loadPatientHomeVitals(ctx.db, patient.id, 40);
  return NextResponse.json({ vitals });
}
