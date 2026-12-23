import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { InventoryManager } from "@/components/inventory/inventory-manager";
import type { InventoryClinicPrintInfo } from "@/components/inventory/inventory-print-voucher";
import { getClinicLegalProfile } from "@/lib/clinic-legal";
import {
  fetchClinicCatalogDrugs,
  getClinicSessionContext,
  getVietnamTodayInfo,
} from "@/lib/db-server";
import type { Drug, InventoryBatch } from "@/lib/types";

export const metadata: Metadata = {
  title: "Kho thuốc",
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
  const ingredientsByDrugId: Record<string, string> = {};
  let isClinicVerified = true;
  let errorMessage = ctx.dbError;
  let clinicInfo: InventoryClinicPrintInfo = {
    name: ctx.clinic.name || "Phòng khám & Nhà thuốc AegisRx",
    address: ctx.clinic.address || "",
    phone: ctx.clinic.phone || "",
    operatingLicenseNumber: "",
    gppCertificateNumber: "",
    pharmacistCertificateNumber: "",
  };

  if (!errorMessage) {
    const [drugsList, batchesRes, legalProfile, ingredientsRes, drugIngRes] =
      await Promise.all([
        fetchClinicCatalogDrugs(ctx.db, ctx.clinic.id),
        ctx.db
          .from("inventory_batches")
          .select(
            "id, clinic_id, drug_id, batch_number, expiry_date, quantity_initial, quantity_remaining, cost_price, created_at, updated_at",
          )
          .eq("clinic_id", ctx.clinic.id)
          .order("expiry_date", { ascending: true })
          .order("created_at", { ascending: true }),
        getClinicLegalProfile(ctx.db, ctx.clinic.id),
        ctx.db.from("active_ingredients").select("id, name"),
        ctx.db
          .from("drug_ingredients")
          .select("drug_id, ingredient_id, amount_mg"),
      ]);

    drugs = drugsList;
    isClinicVerified = legalProfile.verification_status === "VERIFIED";
    clinicInfo = {
      name: ctx.clinic.name || "Phòng khám & Nhà thuốc AegisRx",
      address: ctx.clinic.address || "",
      phone: ctx.clinic.phone || "",
      operatingLicenseNumber: legalProfile.operating_license_number,
      gppCertificateNumber: legalProfile.gpp_certificate_number,
      pharmacistCertificateNumber: legalProfile.pharmacist_certificate_number,
    };
    if (batchesRes.error) {
      errorMessage = `Không thể tải danh sách lô kho: ${batchesRes.error.message}`;
    } else {
      batches = (batchesRes.data ?? []) as InventoryBatch[];
    }

    if (!ingredientsRes.error && !drugIngRes.error) {
      const ingNameById = new Map<string, string>();
      for (const ing of (ingredientsRes.data ?? []) as Array<{
        id: string;
        name: string;
      }>) {
        ingNameById.set(ing.id, ing.name);
      }

      const groupedNames = new Map<string, string[]>();
      for (const di of (drugIngRes.data ?? []) as Array<{
        drug_id: string;
        ingredient_id: string;
        amount_mg: number | null;
      }>) {
        const name = ingNameById.get(di.ingredient_id);
        if (!name) continue;
        const label =
          di.amount_mg && Number(di.amount_mg) > 0
            ? `${name} ${di.amount_mg}mg`
            : name;
        const list = groupedNames.get(di.drug_id) ?? [];
        list.push(label);
        groupedNames.set(di.drug_id, list);
      }

      for (const [drugId, labels] of groupedNames.entries()) {
        ingredientsByDrugId[drugId] = labels.join(", ");
      }
    }
  }

  return (
    <InventoryManager
      initialDrugs={drugs}
      initialBatches={batches}
      ingredientsByDrugId={ingredientsByDrugId}
      clinicInfo={clinicInfo}
      todayStr={todayStr}
      isClinicVerified={isClinicVerified}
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
