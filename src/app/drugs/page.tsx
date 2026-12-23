import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";

import { DrugLookupCatalog } from "@/components/drugs/drug-lookup-catalog";
import { loadEnrichedFormulary } from "@/lib/clinical/drug-lookup";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Tra cứu thuốc phổ biến — AegisRx",
  description:
    "Tra cứu tên thuốc, hoạt chất, liều dùng khuyến cáo, chống chỉ định, tương tác thuốc và nguồn tham chiếu.",
};

function PublicDrugsSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <div className="h-9 w-72 rounded-lg bg-border/60" />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="card h-56 animate-pulse p-5" />
        ))}
      </div>
    </div>
  );
}

async function PublicDrugsLoader({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ q?: string }>;
}) {
  await connection();
  const sp = await searchParamsPromise;
  const db = hasServiceRoleKey() ? createAdminClient() : await createClient();
  const formulary = await loadEnrichedFormulary(db);

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-bold text-ink">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-accessible text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </span>
            <span>AegisRx</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/login" className="btn-outline min-h-[38px] px-3.5 text-xs">
              Đăng nhập bác sĩ
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <DrugLookupCatalog
          drugs={formulary.items}
          mode="PUBLIC"
          initialQuery={sp.q ?? ""}
        />
      </main>
    </div>
  );
}

export default function PublicDrugsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <Suspense fallback={<PublicDrugsSkeleton />}>
      <PublicDrugsLoader searchParamsPromise={searchParams} />
    </Suspense>
  );
}
