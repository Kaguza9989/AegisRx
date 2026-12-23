import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";

import { DrugDetailView } from "@/components/drugs/drug-detail-view";
import { loadDrugMonographByCode } from "@/lib/clinical/drug-lookup";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Thông tin thuốc chi tiết — AegisRx",
  description:
    "Xem hoạt chất, liều dùng khuyến cáo, chống chỉ định, tương tác thuốc và nguồn tham chiếu.",
};

function DetailSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-4">
      <div className="h-7 w-44 rounded bg-border/60" />
      <div className="card h-[520px] animate-pulse p-6" />
    </div>
  );
}

async function PublicDrugDetailLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ code: string }>;
}) {
  await connection();
  const params = await paramsPromise;
  const db = hasServiceRoleKey() ? createAdminClient() : await createClient();
  const drug = await loadDrugMonographByCode(
    db,
    decodeURIComponent(params.code),
  );
  if (!drug) {
    notFound();
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-bold text-ink">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-accessible text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </span>
            <span>AegisRx</span>
          </Link>
          <Link href="/drugs" className="btn-outline min-h-[38px] px-3.5 text-xs">
            Tra cứu thuốc khác
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <DrugDetailView drug={drug} mode="PUBLIC" />
      </main>
    </div>
  );
}

export default function PublicDrugDetailPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <PublicDrugDetailLoader paramsPromise={params} />
    </Suspense>
  );
}
