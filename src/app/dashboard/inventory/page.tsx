import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { InventoryManager } from "@/components/inventory/inventory-manager";
import {
  fetchClinicCatalogDrugs,
  getClinicSessionContext,
  getVietnamTodayInfo,
} from "@/lib/db-server";
import type { Drug, InventoryBatch } from "@/lib/types";

export const metadata: Metadata = {
  title: "Kho Lô–Date FEFO",
};

function InventorySkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="h-8 w-64 rounded-lg bg-border/60" />
        <div className="h-10 w-40 rounded-lg bg-accent" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card h-24 bg-bg p-4" />
        ))}
      </div>
      <div className="card h-72 bg-bg p-6" />
    </div>
  );
}

async function InventoryDataLoader() {
  const ctx = await getClinicSessionContext();
  if (!ctx) {
    redirect("/login");
  }

  const { todayStr } = getVietnamTodayInfo();

  let drugs: Drug[] = [];
  let batches: InventoryBatch[] = [];
  let errorMessage = ctx.dbError;

  if (!errorMessage) {
    const [drugsList, batchesRes] = await Promise.all([
      fetchClinicCatalogDrugs(ctx.db, ctx.clinic.id),
      ctx.db
        .from("inventory_batches")
        .select(
          "id, clinic_id, drug_id, batch_number, expiry_date, quantity_initial, quantity_remaining, cost_price, created_at, updated_at",
        )
        .eq("clinic_id", ctx.clinic.id)
        .order("expiry_date", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);

    drugs = drugsList;
    if (batchesRes.error) {
      errorMessage = `Không thể tải danh sách lô kho: ${batchesRes.error.message}`;
    } else {
      batches = (batchesRes.data ?? []) as InventoryBatch[];
    }
  }

  return (
    <InventoryManager
      initialDrugs={drugs}
      initialBatches={batches}
      todayStr={todayStr}
      dbError={errorMessage}
    />
  );
}

export default function InventoryPage() {
  return (
    <Suspense fallback={<InventorySkeleton />}>
      <InventoryDataLoader />
    </Suspense>
  );
}
