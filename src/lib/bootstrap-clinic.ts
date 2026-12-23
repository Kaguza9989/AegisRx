import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { cache } from "react";

import {
  CLINIC_LEGAL_ENTITY_TYPE,
  getDefaultClinicLegalProfile,
  saveClinicLegalProfile,
} from "@/lib/clinic-legal";
import { serializePatientNotes } from "@/lib/patient-profile";
import {
  normalizeDigits,
  normalizeVietnameseSearch,
} from "@/lib/patient-dedup";
import { appendAuditLog } from "@/lib/security/crypto";
import { ensureDemoActivity, ensureDemoHomeVitalsTable } from "@/lib/demo-activity";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { Clinic, DateString, Drug } from "@/lib/types";

export interface BootstrapClinicResult {
  clinic: Clinic;
  userId: string;
  userEmail: string;
  seededNow: boolean;
  dbError?: string;
}

const DEFAULT_CLINIC_NAME = "Phòng khám & Nhà thuốc AegisRx — Cơ sở 1";
const DEFAULT_CLINIC_ADDRESS =
  "128 Nguyễn Thị Minh Khai, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh";
const DEFAULT_CLINIC_PHONE = "028 3930 1122";
const DEFAULT_BANK_BIN = "970422";
const DEFAULT_BANK_ACCOUNT = "0123456789";
const DEFAULT_BANK_ACCOUNT_NAME = "PHONG KHAM AEGISRX";

const CLINIC_COLUMNS =
  "id, owner_id, name, address, phone, bank_bin, bank_account, bank_account_name, created_at, updated_at";

/** Khóa bất đồng bộ theo userId để chống tạo trùng khi nhiều request đồng thời. */
const inFlightByUser = new Map<string, Promise<BootstrapClinicResult>>();
/** Khóa theo clinicId để không bao giờ seed lặp bệnh nhân/pháp lý song song hoặc nhiều lần. */
const inFlightRichSeedByClinic = new Map<string, Promise<number>>();
const richSeededClinics = new Set<string>();

function addDaysToVietnamDate(daysDelta: number): DateString {
  const now = new Date();
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  vnTime.setUTCDate(vnTime.getUTCDate() + daysDelta);
  return vnTime.toISOString().slice(0, 10);
}

function createFallbackClinic(userId: string): Clinic {
  const nowIso = new Date().toISOString();
  return {
    id: "00000000-0000-0000-0000-000000000000",
    owner_id: userId,
    name: DEFAULT_CLINIC_NAME,
    address: DEFAULT_CLINIC_ADDRESS,
    phone: DEFAULT_CLINIC_PHONE,
    bank_bin: DEFAULT_BANK_BIN,
    bank_account: DEFAULT_BANK_ACCOUNT,
    bank_account_name: DEFAULT_BANK_ACCOUNT_NAME,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

function isPermissionDeniedError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === "42501" || (err.message ?? "").toLowerCase().includes("permission denied");
}

async function resolveWorkingDbClient(
  userClient: SupabaseClient,
): Promise<{ db: SupabaseClient; usingAdmin: boolean; permissionError?: string }> {
  if (!hasServiceRoleKey()) {
    const userProbe = await userClient.from("clinics").select("id").limit(1);
    if (!userProbe.error) {
      return { db: userClient, usingAdmin: false };
    }
    return {
      db: userClient,
      usingAdmin: false,
      permissionError:
        "Thiếu biến SUPABASE_SERVICE_ROLE_KEY trong .env.local nên không thể khởi tạo dữ liệu phòng khám tự động.",
    };
  }

  const admin = createAdminClient();
  const adminProbe = await admin.from("clinics").select("id").limit(1);
  if (!adminProbe.error) {
    return { db: admin, usingAdmin: true };
  }

  if (isPermissionDeniedError(adminProbe.error)) {
    const userProbe = await userClient.from("clinics").select("id").limit(1);
    if (!userProbe.error) {
      return { db: userClient, usingAdmin: false };
    }
    return {
      db: admin,
      usingAdmin: true,
      permissionError:
        "Tài khoản cơ sở dữ liệu Supabase chưa được cấp quyền truy cập bảng (mã lỗi 42501: permission denied). Vui lòng chạy lệnh GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role; và GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role; trong Supabase SQL Editor.",
    };
  }

  return {
    db: admin,
    usingAdmin: true,
    permissionError: adminProbe.error.message,
  };
}

async function ensureRichDemoPatientsAndLegal(
  db: SupabaseClient,
  clinic: Clinic,
  userEmail: string,
): Promise<number> {
  if (richSeededClinics.has(clinic.id)) {
    // Bệnh nhân & pháp lý đã kiểm tra; chỉ bảo đảm hoạt động 7 ngày & chỉ số mẫu nếu cần
    try {
      await ensureDemoActivity(db, clinic, userEmail);
      await ensureDemoHomeVitalsTable(db, clinic.id);
    } catch {
      // Bỏ qua lỗi nạp hoạt động mẫu
    }
    return 0;
  }

  const existingSeedPromise = inFlightRichSeedByClinic.get(clinic.id);
  if (existingSeedPromise) {
    return existingSeedPromise;
  }

  const seedPromise = runEnsureRichDemoPatientsAndLegal(db, clinic, userEmail);
  inFlightRichSeedByClinic.set(clinic.id, seedPromise);
  try {
    return await seedPromise;
  } finally {
    inFlightRichSeedByClinic.delete(clinic.id);
  }
}

async function runEnsureRichDemoPatientsAndLegal(
  db: SupabaseClient,
  clinic: Clinic,
  userEmail: string,
): Promise<number> {
  let patientsSeeded = 0;

  // 1. Đảm bảo hồ sơ pháp lý & 2 bác sĩ có giấy phép hành nghề đã tồn tại
  try {
    const { data: legalRow } = await db
      .from("audit_logs")
      .select("id")
      .eq("clinic_id", clinic.id)
      .eq("entity_type", CLINIC_LEGAL_ENTITY_TYPE)
      .limit(1)
      .maybeSingle<{ id: string }>();

    if (!legalRow) {
      await saveClinicLegalProfile(
        clinic.id,
        userEmail,
        getDefaultClinicLegalProfile(),
        "CLINIC_LEGAL_UPDATED",
      );
    }
  } catch {
    // Bỏ qua nếu chưa có quyền ghi nhật ký
  }

  // 2. Đọc danh sách bệnh nhân hiện có theo clinic_id (kiểm tra lỗi để tuyệt đối không seed mù)
  const { data: existingPatients, error: existingPatientsError } = await db
    .from("patients")
    .select("full_name, birth_year, phone")
    .eq("clinic_id", clinic.id);

  if (existingPatientsError || !existingPatients) {
    return 0;
  }

  const existingNames = new Set(
    existingPatients.map((p) => normalizeVietnameseSearch(String(p.full_name))),
  );
  const existingPhoneYear = new Set(
    existingPatients
      .filter((p) => normalizeDigits(String(p.phone ?? "")).length >= 8)
      .map(
        (p) =>
          `${normalizeDigits(String(p.phone ?? ""))}|${p.birth_year ?? ""}`,
      ),
  );

  const richPatients = [
    {
      clinic_id: clinic.id,
      full_name: "Nguyễn Văn Hòa",
      birth_year: 1948,
      weight_kg: 54,
      phone: "0903124568",
      allergies: ["AMOXICILLIN"],
      notes: serializePatientNotes(
        "Tiền sử dị ứng nặng kháng sinh Amoxicillin, chức năng gan suy giảm nhẹ.",
        {
          guardianPhone: "0903889900",
          hasLiverDisease: true,
        },
      ),
    },
    {
      clinic_id: clinic.id,
      full_name: "Trần Văn Minh",
      birth_year: 1952,
      weight_kg: 62,
      phone: "0918456239",
      allergies: [],
      notes: serializePatientNotes(
        "Người lớn tuổi điều trị cao huyết áp và tiểu đường lâu năm, theo dõi thận định kỳ.",
        {
          guardianPhone: "0909334455",
          hasKidneyDisease: true,
          chronicConditions: ["Cao huyết áp", "Tiểu đường"],
        },
      ),
    },
    {
      clinic_id: clinic.id,
      full_name: "Phạm Thu Hà",
      birth_year: 1996,
      weight_kg: 56,
      phone: "0938221144",
      allergies: [],
      notes: serializePatientNotes(
        "Đang mang thai tuần thứ 24, cần kiểm tra kỹ thuốc chống chỉ định thai kỳ.",
        {
          guardianPhone: "0938221199",
          isPregnant: true,
        },
      ),
    },
    {
      clinic_id: clinic.id,
      full_name: "Bé Lê Gia Bảo",
      birth_year: 2020,
      weight_kg: 18,
      phone: "0977556688",
      allergies: [],
      notes: serializePatientNotes(
        "Trẻ em 18 kg, bắt buộc tính liều cẩn thận theo cân nặng.",
        {
          guardianPhone: "0977556688",
        },
      ),
    },
  ];

  // Kiểm tra kỹ cả họ tên chuẩn hóa lẫn SĐT+năm sinh trước khi insert từng người một
  for (const candidate of richPatients) {
    const normName = normalizeVietnameseSearch(candidate.full_name);
    const phoneYearKey = `${normalizeDigits(candidate.phone)}|${candidate.birth_year}`;
    if (existingNames.has(normName) || existingPhoneYear.has(phoneYearKey)) {
      continue;
    }

    // Hậu kiểm lại lần cuối trên DB ngay trước khi thêm để tránh race giữa nhiều worker
    const { data: dupCheck, error: dupErr } = await db
      .from("patients")
      .select("id")
      .eq("clinic_id", clinic.id)
      .ilike("full_name", candidate.full_name)
      .limit(1);

    if (dupErr || (dupCheck && dupCheck.length > 0)) {
      continue;
    }

    const { error: singleInsertErr } = await db
      .from("patients")
      .insert(candidate);

    if (!singleInsertErr) {
      patientsSeeded += 1;
      existingNames.add(normName);
      existingPhoneYear.add(phoneYearKey);
    }
  }

  richSeededClinics.add(clinic.id);

  // 3. Nạp hoạt động vận hành mẫu 7 ngày gần nhất (chỉ thêm mới, không đè dữ liệu thật)
  try {
    await ensureDemoActivity(db, clinic, userEmail);
    await ensureDemoHomeVitalsTable(db, clinic.id);
  } catch {
    // Không làm hỏng luồng đăng nhập nếu bước nạp dữ liệu mẫu gặp sự cố
  }

  return patientsSeeded;
}

async function seedClinicResources(
  db: SupabaseClient,
  clinic: Clinic,
  userEmail: string,
): Promise<{ patientsSeeded: number; batchesSeeded: number }> {
  let batchesSeeded = 0;

  // 1. Seed hồ sơ pháp lý + 4 bệnh nhân mẫu đa dạng
  const patientsSeeded = await ensureRichDemoPatientsAndLegal(
    db,
    clinic,
    userEmail,
  );

  // 2. Nạp lô thuốc mẫu FEFO cho danh mục thuốc is_global = true
  const { count: existingBatchCount } = await db
    .from("inventory_batches")
    .select("id", { count: "exact", head: true })
    .eq("clinic_id", clinic.id);

  if ((existingBatchCount ?? 0) === 0) {
    const { data: globalDrugs } = await db
      .from("drugs")
      .select("id, code, brand_name, unit_price")
      .eq("is_global", true)
      .order("code", { ascending: true });

    const drugsList = (globalDrugs ?? []) as Pick<
      Drug,
      "id" | "code" | "brand_name" | "unit_price"
    >[];

    if (drugsList.length > 0) {
      const expiredDate = addDaysToVietnamDate(-5);
      const nearDate1 = addDaysToVietnamDate(12);
      const nearDate2 = addDaysToVietnamDate(14);
      const longDate = addDaysToVietnamDate(365);

      const batchRows: Array<{
        clinic_id: string;
        drug_id: string;
        batch_number: string;
        expiry_date: DateString;
        quantity_initial: number;
        quantity_remaining: number;
        cost_price: number;
      }> = [];

      drugsList.forEach((drug, idx) => {
        const cleanCode = drug.code.replace(/[^A-Z0-9]/gi, "").toUpperCase();
        const baseCost = Math.max(
          500,
          Math.round((Number(drug.unit_price) || 2000) * 0.7),
        );

        if (idx === 0) {
          // 1 lô đã hết hạn (5 ngày trước) để test FEFO chặn xuất thuốc quá date
          batchRows.push({
            clinic_id: clinic.id,
            drug_id: drug.id,
            batch_number: `LOT-${cleanCode}-EXP`,
            expiry_date: expiredDate,
            quantity_initial: 50,
            quantity_remaining: 30,
            cost_price: baseCost,
          });
          // 1 lô cận date (12 ngày tới)
          batchRows.push({
            clinic_id: clinic.id,
            drug_id: drug.id,
            batch_number: `LOT-${cleanCode}-NEAR1`,
            expiry_date: nearDate1,
            quantity_initial: 60,
            quantity_remaining: 45,
            cost_price: baseCost,
          });
          // 1 lô hạn dài (12 tháng tới)
          batchRows.push({
            clinic_id: clinic.id,
            drug_id: drug.id,
            batch_number: `LOT-${cleanCode}-LONG`,
            expiry_date: longDate,
            quantity_initial: 200,
            quantity_remaining: 200,
            cost_price: baseCost,
          });
        } else if (idx === 1) {
          // 1 lô cận date (14 ngày tới) + 1 lô hạn dài (12 tháng)
          batchRows.push({
            clinic_id: clinic.id,
            drug_id: drug.id,
            batch_number: `LOT-${cleanCode}-NEAR2`,
            expiry_date: nearDate2,
            quantity_initial: 50,
            quantity_remaining: 40,
            cost_price: baseCost,
          });
          batchRows.push({
            clinic_id: clinic.id,
            drug_id: drug.id,
            batch_number: `LOT-${cleanCode}-LONG`,
            expiry_date: longDate,
            quantity_initial: 180,
            quantity_remaining: 180,
            cost_price: baseCost,
          });
        } else {
          // Các thuốc global còn lại: nạp lô hạn dài 12 tháng
          batchRows.push({
            clinic_id: clinic.id,
            drug_id: drug.id,
            batch_number: `LOT-${cleanCode}-LONG`,
            expiry_date: longDate,
            quantity_initial: 200,
            quantity_remaining: 200,
            cost_price: baseCost,
          });
        }
      });

      const { error: batchInsertError } = await db
        .from("inventory_batches")
        .insert(batchRows);

      if (!batchInsertError) {
        batchesSeeded = batchRows.length;
      }
    }
  }

  // 3. Ghi 1 bản ghi khởi tạo vào audit_logs bằng appendAuditLog
  try {
    await appendAuditLog(
      clinic.id,
      userEmail,
      "CLINIC_INITIALIZED",
      "clinics",
      clinic.id,
      {
        clinic_name: clinic.name,
        seeded_patients: patientsSeeded,
        seeded_batches: batchesSeeded,
      },
    );
  } catch {
    // Fallback an toàn nếu audit_logs chưa có quyền ghi cho service_role
  }

  return { patientsSeeded, batchesSeeded };
}

async function runBootstrapClinic(
  userId: string,
  userEmail: string,
  userClient: SupabaseClient,
): Promise<BootstrapClinicResult> {
  const { db, permissionError } = await resolveWorkingDbClient(userClient);
  if (permissionError) {
    return {
      clinic: createFallbackClinic(userId),
      userId,
      userEmail,
      seededNow: false,
      dbError: permissionError,
    };
  }

  const { data: existingList, error: fetchError } = await db
    .from("clinics")
    .select(CLINIC_COLUMNS)
    .eq("owner_id", userId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(1);

  if (fetchError) {
    return {
      clinic: createFallbackClinic(userId),
      userId,
      userEmail,
      seededNow: false,
      dbError: `Không thể truy vấn cơ sở: ${fetchError.message}`,
    };
  }

  if (existingList && existingList.length > 0) {
    const existingClinic = existingList[0] as Clinic;
    await ensureRichDemoPatientsAndLegal(db, existingClinic, userEmail);
    return {
      clinic: existingClinic,
      userId,
      userEmail,
      seededNow: false,
    };
  }

  // Chưa có cơ sở → tạo mới
  const { data: inserted, error: insertError } = await db
    .from("clinics")
    .insert({
      owner_id: userId,
      name: DEFAULT_CLINIC_NAME,
      address: DEFAULT_CLINIC_ADDRESS,
      phone: DEFAULT_CLINIC_PHONE,
      bank_bin: DEFAULT_BANK_BIN,
      bank_account: DEFAULT_BANK_ACCOUNT,
      bank_account_name: DEFAULT_BANK_ACCOUNT_NAME,
    })
    .select(CLINIC_COLUMNS)
    .single<Clinic>();

  if (insertError) {
    // Nếu đụng unique constraint khi chạy đồng thời → đọc lại bản ghi vừa được tạo
    if (insertError.code === "23505") {
      const { data: retryClinic } = await db
        .from("clinics")
        .select(CLINIC_COLUMNS)
        .eq("owner_id", userId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(1)
        .maybeSingle<Clinic>();

      if (retryClinic) {
        return {
          clinic: retryClinic,
          userId,
          userEmail,
          seededNow: false,
        };
      }
    }

    return {
      clinic: createFallbackClinic(userId),
      userId,
      userEmail,
      seededNow: false,
      dbError: `Không thể khởi tạo cơ sở mặc định: ${insertError.message}`,
    };
  }

  // Kiểm tra hậu kiểm chống tạo trùng ngay cả khi DB không có UNIQUE(owner_id)
  const { data: allOwnerClinics } = await db
    .from("clinics")
    .select(CLINIC_COLUMNS)
    .eq("owner_id", userId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (allOwnerClinics && allOwnerClinics.length > 1) {
    const primaryClinic = allOwnerClinics[0] as Clinic;
    if (primaryClinic.id !== inserted.id) {
      await db.from("clinics").delete().eq("id", inserted.id);
      return {
        clinic: primaryClinic,
        userId,
        userEmail,
        seededNow: false,
      };
    }
  }

  await seedClinicResources(db, inserted, userEmail);

  return {
    clinic: inserted,
    userId,
    userEmail,
    seededNow: true,
  };
}

/**
 * Tự động kiểm tra và khởi tạo cơ sở mẫu cho người dùng hiện tại.
 * An toàn khi nhiều component/tab cùng gọi đồng thời.
 */
export async function bootstrapClinic(
  userId: string,
  userEmail: string,
  userClient?: SupabaseClient,
): Promise<BootstrapClinicResult> {
  const existingPromise = inFlightByUser.get(userId);
  if (existingPromise) {
    return existingPromise;
  }

  const clientPromise = (async () => {
    const client = userClient ?? (await createClient());
    return runBootstrapClinic(userId, userEmail, client);
  })();

  inFlightByUser.set(userId, clientPromise);
  try {
    return await clientPromise;
  } finally {
    inFlightByUser.delete(userId);
  }
}

/**
 * Lấy thông tin user đang đăng nhập và cơ sở của họ (tự động seed lần đầu).
 * Dùng `React.cache` để deduplicate trong cùng một lượt render server.
 */
export const getOrBootstrapClinic = cache(
  async (): Promise<BootstrapClinicResult | null> => {
    await connection();
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return null;
    }

    const actorEmail = user.email ?? `user-${user.id.slice(0, 8)}@aegisrx.vn`;
    return bootstrapClinic(user.id, actorEmail, supabase);
  },
);
