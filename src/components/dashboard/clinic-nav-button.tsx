import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AlertCircle, Building2, CheckCircle2 } from "lucide-react";

import { getClinicLegalProfile } from "@/lib/clinic-legal";
import { getClinicSessionContext } from "@/lib/db-server";

function ClinicNavSkeleton() {
  return (
    <div className="h-9 w-56 rounded-md border border-border bg-bg-subtle" />
  );
}

async function ClinicNavInner() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    redirect("/login");
  }

  const legal = await getClinicLegalProfile(ctx.db, ctx.clinic.id);
  const isVerified = legal.verification_status === "VERIFIED";

  return (
    <Link
      href="/clinic-profile"
      title="Mở Hồ sơ pháp lý & Danh sách bác sĩ"
      className="flex max-w-[300px] items-center gap-2 rounded-md border border-border bg-bg-subtle px-2.5 py-1.5 transition-colors hover:border-border-accent hover:bg-surface-highlight"
    >
      <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
      <span className="truncate text-xs font-semibold text-ink">
        {ctx.clinic.name}
      </span>
      {isVerified ? (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#bbf7d0] bg-safe-bg px-2 py-0.5 text-[10px] font-bold text-safe-fg">
          <CheckCircle2 className="h-3 w-3" aria-hidden />
          Đã xác thực
        </span>
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#fde68a] bg-warning-bg px-2 py-0.5 text-[10px] font-bold text-warning-fg">
          <AlertCircle className="h-3 w-3" aria-hidden />
          Chờ xác minh
        </span>
      )}
    </Link>
  );
}

export function ClinicNavButton() {
  return (
    <Suspense fallback={<ClinicNavSkeleton />}>
      <ClinicNavInner />
    </Suspense>
  );
}
