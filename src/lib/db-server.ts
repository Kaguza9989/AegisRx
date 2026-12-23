import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { getOrBootstrapClinic } from "@/lib/bootstrap-clinic";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Clinic, DateString, Drug } from "@/lib/types";

export interface ClinicSessionContext {
  clinic: Clinic;
  userId: string;
  userEmail: string;
  db: SupabaseClient;
  dbError?: string;
}

export function getVietnamTodayInfo(): {
  todayStr: DateString;
  in30DaysStr: DateString;
  currentYear: number;
  currentHour: number;
} {
  const now = new Date();
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const todayStr = vnNow.toISOString().slice(0, 10);
  const currentYear = vnNow.getUTCFullYear();
  const currentHour = vnNow.getUTCHours();

  const vnIn30 = new Date(vnNow.getTime());
  vnIn30.setUTCDate(vnIn30.getUTCDate() + 30);
  const in30DaysStr = vnIn30.toISOString().slice(0, 10);

  return { todayStr, in30DaysStr, currentYear, currentHour };
}

export async function getClinicSessionContext(): Promise<ClinicSessionContext | null> {
  const boot = await getOrBootstrapClinic();
  if (!boot) {
    return null;
  }

  if (!hasServiceRoleKey()) {
    return {
      clinic: boot.clinic,
      userId: boot.userId,
      userEmail: boot.userEmail,
      db: await createClient(),
      dbError: boot.dbError,
    };
  }

  const admin = createAdminClient();
  const probe = await admin.from("clinics").select("id").limit(1);
  const db = !probe.error ? admin : await createClient();

  return {
    clinic: boot.clinic,
    userId: boot.userId,
    userEmail: boot.userEmail,
    db,
    dbError: boot.dbError,
  };
}

const DRUG_COLUMNS =
  "id, clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global, created_at";

export async function fetchClinicCatalogDrugs(
  db: SupabaseClient,
  clinicId: string,
): Promise<Drug[]> {
  const [globalRes, clinicRes] = await Promise.all([
    db.from("drugs").select(DRUG_COLUMNS).eq("is_global", true),
    db.from("drugs").select(DRUG_COLUMNS).eq("clinic_id", clinicId),
  ]);

  const byId = new Map<string, Drug>();
  for (const row of (globalRes.data ?? []) as Drug[]) {
    byId.set(row.id, row);
  }
  for (const row of (clinicRes.data ?? []) as Drug[]) {
    byId.set(row.id, row);
  }

  return Array.from(byId.values()).sort((a, b) =>
    a.brand_name.localeCompare(b.brand_name, "vi"),
  );
}
