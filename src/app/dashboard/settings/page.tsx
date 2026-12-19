import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  SettingsManager,
  type StressBatchOption,
} from "@/components/settings/settings-manager";
import {
  fetchClinicCatalogDrugs,
  getClinicSessionContext,
  getVietnamTodayInfo,
} from "@/lib/db-server";
import {
  API_KEY_PUBLIC_COLUMNS,
  type ApiKey,
  type AuditLog,
  type InventoryBatch,
} from "@/lib/types";

export const metadata: Metadata = {
  title: "Lịch sử đối soát & Cài đặt",
};

function SettingsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-80 rounded-lg bg-border/60" />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card h-72 bg-bg p-6" />
        <div className="card h-72 bg-bg p-6" />
      </div>
    </div>
  );
}

async function SettingsDataLoader() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    redirect("/login");
  }

  if (ctx.dbError) {
    return (
      <div className="card border-critical-fg/30 bg-critical-bg/40 p-6 text-critical-fg">
        <h1 className="text-lg font-bold">
          Không thể tải trang Lịch sử đối soát
        </h1>
        <p className="mt-1 text-sm">{ctx.dbError}</p>
      </div>
    );
  }

  const { todayStr } = getVietnamTodayInfo();

  const [apiKeysRes, auditRes, batchesRes, drugs, rxRes] = await Promise.all([
    ctx.db
      .from("api_keys")
      .select(API_KEY_PUBLIC_COLUMNS)
      .eq("clinic_id", ctx.clinic.id)
      .order("created_at", { ascending: false }),
    ctx.db
      .from("audit_logs")
      .select(
        "id, clinic_id, actor_label, action, entity_type, entity_id, payload, prev_hash, record_hash, created_at",
      )
      .eq("clinic_id", ctx.clinic.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(25),
    ctx.db
      .from("inventory_batches")
      .select(
        "id, clinic_id, drug_id, batch_number, expiry_date, quantity_initial, quantity_remaining, cost_price, created_at, updated_at",
      )
      .eq("clinic_id", ctx.clinic.id)
      .order("expiry_date", { ascending: true }),
    fetchClinicCatalogDrugs(ctx.db, ctx.clinic.id),
    ctx.db
      .from("prescriptions")
      .select("code, created_at")
      .eq("clinic_id", ctx.clinic.id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const drugNameMap = new Map(drugs.map((d) => [d.id, d.brand_name]));
  const batchOptions: StressBatchOption[] = (
    (batchesRes.data ?? []) as InventoryBatch[]
  ).map((b) => ({
    id: b.id,
    batch_number: b.batch_number,
    drug_name: drugNameMap.get(b.drug_id) ?? "Thuốc",
    expiry_date: b.expiry_date,
    quantity_remaining: Number(b.quantity_remaining),
    is_expired: b.expiry_date <= todayStr,
  }));

  const recentCodes = ((rxRes.data ?? []) as Array<{ code: string }>).map(
    (r) => r.code,
  );

  return (
    <SettingsManager
      initialClinic={ctx.clinic}
      initialApiKeys={(apiKeysRes.data ?? []) as ApiKey[]}
      initialAuditLogs={(auditRes.data ?? []) as AuditLog[]}
      initialBatches={batchOptions}
      recentPrescriptionCodes={recentCodes}
    />
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsDataLoader />
    </Suspense>
  );
}