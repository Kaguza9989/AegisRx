import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { DoctorPassClient } from "@/components/public/doctor-pass-client";
import { getVietnamTodayInfo } from "@/lib/db-server";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "Mã xem đơn tạm (15 phút) — AegisRx",
  description:
    "Trang xem nhanh đơn thuốc bằng mã 4 chữ số, tự hết hạn sau 15 phút để bảo vệ riêng tư.",
};

function DoctorPassSkeleton() {
  return (
    <div className="min-h-screen bg-bg-subtle px-4 py-12">
      <div className="mx-auto max-w-md card p-6 space-y-4">
        <div className="mx-auto h-12 w-12 rounded-full bg-accent" />
        <div className="mx-auto h-5 w-48 rounded bg-border/60" />
        <div className="h-12 w-full rounded-lg bg-border/40" />
      </div>
    </div>
  );
}

async function fetchDoctorPassMeta(shareToken: string) {
  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("prescriptions")
    .select("code, clinic_id, doctor_pass_pin_hash, doctor_pass_expires_at")
    .eq("share_token", shareToken)
    .maybeSingle<{
      code: string;
      clinic_id: string;
      doctor_pass_pin_hash: string | null;
      doctor_pass_expires_at: string | null;
    }>();

  if (error || !row) {
    return null;
  }

  const { data: clinic } = await admin
    .from("clinics")
    .select("name")
    .eq("id", row.clinic_id)
    .maybeSingle<{ name: string }>();

  const nowMs = Date.now();
  const expiresMs = row.doctor_pass_expires_at
    ? new Date(row.doctor_pass_expires_at).getTime()
    : 0;
  const hasActivePass =
    Boolean(row.doctor_pass_pin_hash) &&
    Boolean(row.doctor_pass_expires_at) &&
    expiresMs > nowMs;

  return {
    code: row.code,
    clinicName: clinic?.name ?? "Phòng khám AegisRx",
    hasActivePass,
    expiresAt: hasActivePass ? row.doctor_pass_expires_at : null,
    initialRemainingMs: hasActivePass ? Math.max(0, expiresMs - nowMs) : 0,
  };
}

async function DoctorPassLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ shareToken: string }>;
}) {
  const { shareToken } = await paramsPromise;
  await connection();
  if (!shareToken || shareToken.length < 8) {
    notFound();
  }

  const meta = await fetchDoctorPassMeta(shareToken);
  if (!meta) {
    notFound();
  }

  const { currentYear } = getVietnamTodayInfo();

  return (
    <DoctorPassClient
      shareToken={shareToken}
      prescriptionCode={meta.code}
      clinicName={meta.clinicName}
      hasActivePass={meta.hasActivePass}
      expiresAt={meta.expiresAt}
      initialRemainingMs={meta.initialRemainingMs}
      currentYear={currentYear}
    />
  );
}

export default function DoctorPassPage({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}) {
  return (
    <Suspense fallback={<DoctorPassSkeleton />}>
      <DoctorPassLoader paramsPromise={params} />
    </Suspense>
  );
}