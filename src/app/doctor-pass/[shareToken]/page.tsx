import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DoctorPassClient } from "@/components/public/doctor-pass-client";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "Thẻ Bác sĩ Zero-Trust (Doctor Pass) — AegisRx",
  description:
    "Cổng tra cứu lâm sàng khẩn cấp bảo vệ bằng mã PIN 4 số tự hủy sau 15 phút.",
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

  const expiresMs = row.doctor_pass_expires_at
    ? new Date(row.doctor_pass_expires_at).getTime()
    : 0;
  const hasActivePass =
    Boolean(row.doctor_pass_pin_hash) &&
    Boolean(row.doctor_pass_expires_at) &&
    expiresMs > Date.now();

  return {
    code: row.code,
    clinicName: clinic?.name ?? "Phòng khám & Nhà thuốc AegisRx",
    hasActivePass,
    expiresAt: hasActivePass ? row.doctor_pass_expires_at : null,
  };
}

async function DoctorPassLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ shareToken: string }>;
}) {
  const { shareToken } = await paramsPromise;
  if (!shareToken || shareToken.length < 8) {
    notFound();
  }

  const meta = await fetchDoctorPassMeta(shareToken);
  if (!meta) {
    notFound();
  }

  return (
    <DoctorPassClient
      shareToken={shareToken}
      prescriptionCode={meta.code}
      clinicName={meta.clinicName}
      hasActivePass={meta.hasActivePass}
      expiresAt={meta.expiresAt}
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