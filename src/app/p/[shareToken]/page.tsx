import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  ElderlyPillboxView,
  type DaySessionGroup,
  type SessionDrugLine,
} from "@/components/public/elderly-pillbox-view";
import { PillboxPrivacyGate } from "@/components/public/pillbox-privacy-gate";
import type { PrintableDrugItem } from "@/components/public/printable-prescription-sheet";
import { getClinicLegalProfile } from "@/lib/clinic-legal";
import type { ScheduleSlot } from "@/lib/clinical/safety-engine";
import { getVietnamTodayInfo } from "@/lib/db-server";
import { parsePatientProfile } from "@/lib/patient-profile";
import {
  extractPrescriptionMeta,
  getCheckinKey,
  sanitizeSafetyReportForClient,
  type DoseCheckinRecord,
  type DosePeriod,
} from "@/lib/prescription-meta";
import { isMissingSchemaError } from "@/lib/schema-compat";
import { loadPatientHomeVitals } from "@/lib/home-vitals";
import { triggerOpportunisticReminderSweep } from "@/lib/reminders/dispatcher";
import {
  isDemoPatientName,
  verifyPillboxAccess,
} from "@/lib/security/pillbox-access";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type Clinic,
  type Drug,
  type Patient,
  type Prescription,
  type PrescriptionItem,
} from "@/lib/types";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}): Promise<Metadata> {
  const { shareToken } = await params;
  return {
    title: "Sổ thuốc người bệnh — AegisRx",
    description:
      "Xem lịch uống thuốc Sáng - Trưa - Tối, bật nhắc giờ Web Push, nghe đọc hướng dẫn và đánh dấu Đã uống cho người bệnh.",
    manifest: `/api/pillbox/${encodeURIComponent(shareToken)}/manifest`,
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "Sổ thuốc AegisRx",
    },
  };
}

function PillboxSkeleton() {
  return (
    <div className="min-h-screen px-4 py-8">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="h-10 w-64 rounded-lg bg-border/60" />
        <div className="card h-[560px] bg-bg p-6" />
      </div>
    </div>
  );
}

function buildSessionsAndPrintable(
  items: PrescriptionItem[],
  drugMap: Map<string, Drug>,
  scheduleSlots: ScheduleSlot[],
): { sessions: DaySessionGroup[]; printableItems: PrintableDrugItem[] } {
  const morning: SessionDrugLine[] = [];
  const noon: SessionDrugLine[] = [];
  const evening: SessionDrugLine[] = [];

  const doseCountsByDrug = new Map<
    string,
    { m: number; n: number; e: number; meal: string }
  >();

  if (scheduleSlots.length > 0) {
    for (const slot of scheduleSlots) {
      const target =
        slot.period === "MORNING"
          ? morning
          : slot.period === "NOON"
            ? noon
            : evening;
      for (const d of slot.drugs) {
        const drugRow = drugMap.get(d.drug_id);
        target.push({
          key: `${slot.slot_id}-${d.drug_id}`,
          drug_code: drugRow?.code ?? null,
          brand_name: d.brand_name,
          dose_text: `${d.dose_units_per_take} ${d.unit}`,
          instruction: d.meal_instruction,
          separation_note: d.separation_note,
        });

        const curr = doseCountsByDrug.get(d.drug_id) ?? {
          m: 0,
          n: 0,
          e: 0,
          meal: d.meal_instruction,
        };
        if (slot.period === "MORNING") curr.m += d.dose_units_per_take;
        else if (slot.period === "NOON") curr.n += d.dose_units_per_take;
        else curr.e += d.dose_units_per_take;
        doseCountsByDrug.set(d.drug_id, curr);
      }
    }
  } else {
    for (const item of items) {
      const drug = drugMap.get(item.drug_id);
      const brand = drug?.brand_name ?? "Thuốc trong đơn";
      const unit = drug?.unit ?? "viên";
      const meal =
        drug?.meal_timing === "BEFORE_MEAL"
          ? "Uống trước ăn 30 phút"
          : drug?.meal_timing === "AFTER_MEAL"
            ? "Uống sau ăn"
            : "Uống trong hoặc ngoài bữa ăn";

      const doses = Number(item.doses_per_day);
      const entry = {
        m: doses >= 1 ? Number(item.dose_units_per_take) : 0,
        n: doses >= 3 ? Number(item.dose_units_per_take) : 0,
        e: doses >= 2 ? Number(item.dose_units_per_take) : 0,
        meal,
      };
      doseCountsByDrug.set(item.drug_id, entry);

      if (entry.m > 0) {
        morning.push({
          key: `m-${item.id}`,
          drug_code: drug?.code ?? null,
          brand_name: brand,
          dose_text: `${entry.m} ${unit}`,
          instruction: meal,
          separation_note: null,
        });
      }
      if (entry.n > 0) {
        noon.push({
          key: `n-${item.id}`,
          drug_code: drug?.code ?? null,
          brand_name: brand,
          dose_text: `${entry.n} ${unit}`,
          instruction: meal,
          separation_note: null,
        });
      }
      if (entry.e > 0) {
        evening.push({
          key: `e-${item.id}`,
          drug_code: drug?.code ?? null,
          brand_name: brand,
          dose_text: `${entry.e} ${unit}`,
          instruction: meal,
          separation_note: null,
        });
      }
    }
  }

  const printableItems: PrintableDrugItem[] = items.map((item) => {
    const drug = drugMap.get(item.drug_id);
    const counts = doseCountsByDrug.get(item.drug_id);
    const fallbackMeal =
      drug?.meal_timing === "BEFORE_MEAL"
        ? "Trước ăn 30 phút"
        : drug?.meal_timing === "AFTER_MEAL"
          ? "Sau ăn"
          : "Trong/ngoài bữa ăn";
    return {
      id: item.id,
      brand_name: drug?.brand_name ?? "Thuốc trong đơn",
      unit: drug?.unit ?? "viên",
      quantity: Number(item.quantity),
      dose_units_per_take: Number(item.dose_units_per_take),
      doses_per_day: Number(item.doses_per_day),
      days_supply: Number(item.days_supply),
      morning_dose: counts?.m ?? 0,
      noon_dose: counts?.n ?? 0,
      evening_dose: counts?.e ?? 0,
      meal_instruction: counts?.meal ?? fallbackMeal,
    };
  });

  return {
    sessions: [
      {
        period: "MORNING",
        title: "Buổi sáng",
        timeHint: "06:30 – 08:30",
        drugs: morning,
      },
      {
        period: "NOON",
        title: "Buổi trưa",
        timeHint: "11:30 – 13:00",
        drugs: noon,
      },
      {
        period: "EVENING",
        title: "Buổi tối",
        timeHint: "17:30 – 21:30",
        drugs: evening,
      },
    ],
    printableItems,
  };
}

async function DigitalPillboxContent({
  paramsPromise,
  searchParamsPromise,
}: {
  paramsPromise: Promise<{ shareToken: string }>;
  searchParamsPromise: Promise<{ print?: string }>;
}) {
  const [{ shareToken }, sp] = await Promise.all([
    paramsPromise,
    searchParamsPromise,
  ]);
  await connection();
  if (!shareToken || shareToken.length < 8) {
    notFound();
  }

  const admin = createAdminClient();
  const { data: prescription, error } = await admin
    .from("prescriptions")
    .select(PRESCRIPTION_PUBLIC_COLUMNS)
    .eq("share_token", shareToken)
    .maybeSingle<Prescription>();

  if (error || !prescription) {
    notFound();
  }

  const [
    clinicRes,
    patientRes,
    itemsRes,
    catalogRes,
    legalProfile,
    accessCheck,
    doseLogsRes,
  ] = await Promise.all([
    admin
      .from("clinics")
      .select(
        "id, owner_id, name, address, phone, bank_bin, bank_account, bank_account_name, created_at, updated_at",
      )
      .eq("id", prescription.clinic_id)
      .maybeSingle<Clinic>(),
    admin
      .from("patients")
      .select(
        "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
      )
      .eq("id", prescription.patient_id)
      .maybeSingle<Patient>(),
    admin
      .from("prescription_items")
      .select(
        "id, prescription_id, drug_id, quantity, dose_units_per_take, doses_per_day, days_supply, unit_price, allocated_batches",
      )
      .eq("prescription_id", prescription.id),
    admin
      .from("drugs")
      .select("id, code, brand_name, unit")
      .eq("is_global", true)
      .order("brand_name", { ascending: true }),
    getClinicLegalProfile(admin, prescription.clinic_id),
    verifyPillboxAccess(shareToken),
    admin
      .from("prescription_dose_logs")
      .select("dose_date, period, taken, taken_at")
      .eq("prescription_id", prescription.id),
  ]);

  const clinic = clinicRes.data;
  const patient = patientRes.data;
  // Bảo mật chặt: bỏ bypass `?print=1` cho người lạ; chỉ cookie đúng shareToken hoặc chủ phòng khám đã đăng nhập mới mở được
  const isUnlocked = accessCheck.authorized;

  if (!isUnlocked && patient) {
    const phoneDigits = (patient.phone ?? "").replace(/\D/g, "");
    const { profile } = parsePatientProfile(patient.notes);
    const guardianDigits = profile.guardianPhone.replace(/\D/g, "");
    const demoHint = isDemoPatientName(patient.full_name)
      ? phoneDigits.length >= 4
        ? phoneDigits.slice(-4)
        : guardianDigits.length >= 4
          ? guardianDigits.slice(-4)
          : patient.birth_year
            ? String(patient.birth_year)
            : null
      : null;

    return (
      <PillboxPrivacyGate
        shareToken={shareToken}
        prescriptionCode={prescription.code}
        clinicName={clinic?.name ?? "Phòng khám AegisRx"}
        demoHint={demoHint}
      />
    );
  }

  const items = (itemsRes.data ?? []) as PrescriptionItem[];
  const drugIds = Array.from(new Set(items.map((i) => i.drug_id)));
  let drugMap = new Map<string, Drug>();

  if (drugIds.length > 0) {
    const drugsRes = await admin
      .from("drugs")
      .select(
        "id, clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global, created_at",
      )
      .in("id", drugIds);
    drugMap = new Map(
      ((drugsRes.data ?? []) as Drug[]).map((d) => [d.id, d]),
    );
  }

  const { todayStr, currentYear, currentHour } = getVietnamTodayInfo();
  const scheduleSlots = Array.isArray(prescription.schedule_plan)
    ? (prescription.schedule_plan as unknown as ScheduleSlot[])
    : [];
  const baseMeta = extractPrescriptionMeta(prescription.safety_report);
  const mergedCheckins: Record<string, DoseCheckinRecord> = {
    ...(baseMeta.dose_checkins ?? {}),
  };
  if (!doseLogsRes.error && Array.isArray(doseLogsRes.data)) {
    for (const row of doseLogsRes.data as Array<{
      dose_date: string;
      period: DosePeriod;
      taken: boolean;
      taken_at: string;
    }>) {
      if (!row.dose_date || !row.period) continue;
      const key = getCheckinKey(row.dose_date, row.period);
      const existing = mergedCheckins[key];
      if (!existing || Date.parse(row.taken_at) >= Date.parse(existing.taken_at)) {
        mergedCheckins[key] = {
          taken: Boolean(row.taken),
          taken_at: row.taken_at,
        };
      }
    }
  } else if (doseLogsRes.error && !isMissingSchemaError(doseLogsRes.error)) {
    // Bỏ qua lỗi đọc bảng phụ để không chặn hiển thị Sổ thuốc
  }
  const meta = { ...baseMeta, dose_checkins: mergedCheckins };
  const initialVitals = await loadPatientHomeVitals(
    admin,
    prescription.patient_id,
    8,
  );
  const { sessions, printableItems } = buildSessionsAndPrintable(
    items,
    drugMap,
    scheduleSlots,
  );

  const bankBin = clinic?.bank_bin || "970422";
  const bankAccount = clinic?.bank_account || "0123456789";
  const bankAccountName = clinic?.bank_account_name || "PHONG KHAM AEGISRX";
  const vietQrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankBin)}-${encodeURIComponent(bankAccount)}-compact2.png?amount=${Math.round(Number(prescription.total_amount))}&addInfo=${encodeURIComponent(`AEGISRX ${prescription.code}`)}&accountName=${encodeURIComponent(bankAccountName)}`;
  const appBaseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  ).replace(/\/+$/, "");

  const safePrescription: Prescription = {
    ...prescription,
    safety_report: sanitizeSafetyReportForClient(prescription.safety_report),
  };

  triggerOpportunisticReminderSweep();

  return (
    <ElderlyPillboxView
      shareToken={shareToken}
      clinic={clinic}
      operatingLicenseNumber={legalProfile.operating_license_number}
      isClinicVerified={legalProfile.verification_status === "VERIFIED"}
      patient={patient}
      currentYear={currentYear}
      prescription={safePrescription}
      meta={meta}
      todayStr={todayStr}
      sessions={sessions}
      printableItems={printableItems}
      catalogDrugs={
        (catalogRes.data ?? []) as Pick<
          Drug,
          "id" | "code" | "brand_name" | "unit"
        >[]
      }
      vietQrUrl={vietQrUrl}
      bankBin={bankBin}
      bankAccount={bankAccount}
      bankAccountName={bankAccountName}
      pillboxAbsoluteUrl={`${appBaseUrl}/p/${shareToken}`}
      initialVitals={initialVitals}
      currentHour={currentHour}
      autoPrint={sp.print === "1"}
    />
  );
}

export default function DigitalPillboxPage({
  params,
  searchParams,
}: {
  params: Promise<{ shareToken: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  return (
    <Suspense fallback={<PillboxSkeleton />}>
      <DigitalPillboxContent
        paramsPromise={params}
        searchParamsPromise={searchParams}
      />
    </Suspense>
  );
}
