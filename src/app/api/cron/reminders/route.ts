import { NextResponse } from "next/server";

import { getClinicSessionContext } from "@/lib/db-server";
import { dispatchDueMedicationReminders } from "@/lib/reminders/dispatcher";
import { createAdminClient } from "@/lib/supabase/admin";

async function handleCron(request: Request) {
  const authHeader = request.headers.get("authorization") ?? "";
  const cronSecret = process.env.CRON_SECRET;

  let clinicIdFilter: string | undefined;
  let authorized = false;

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    authorized = true;
  } else {
    const ctx = await getClinicSessionContext();
    if (ctx) {
      authorized = true;
      clinicIdFilter = ctx.clinic.id;
    }
  }

  if (!authorized) {
    return NextResponse.json(
      { error: "Không có quyền kích hoạt bộ gửi nhắc uống thuốc." },
      { status: 401 },
    );
  }

  const admin = createAdminClient();
  const result = await dispatchDueMedicationReminders({
    db: admin,
    now: new Date(),
    clinicId: clinicIdFilter,
  });

  return NextResponse.json({
    ok: true,
    executed_at: new Date().toISOString(),
    ...result,
  });
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
