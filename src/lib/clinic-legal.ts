import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { appendAuditLog } from "@/lib/security/crypto";
import type { Json } from "@/lib/types";

export interface ClinicDoctor {
  id: string;
  full_name: string;
  specialty: string;
  license_number: string;
  is_active: boolean;
}

export interface ClinicLegalProfile {
  verification_status: "VERIFIED" | "PENDING";
  operating_license_number: string;
  facility_code: string;
  gpp_certificate_number: string;
  pharmacist_certificate_number: string;
  issuing_authority: string;
  license_image_data_url: string;
  doctors: ClinicDoctor[];
}

export const CLINIC_LEGAL_ENTITY_TYPE = "clinic_legal_profile";

const DEFAULT_LICENSE_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="440" viewBox="0 0 760 440">
    <rect width="760" height="440" fill="#F8FAFC" rx="12"/>
    <rect x="20" y="20" width="720" height="400" fill="#FFFFFF" stroke="#0284C7" stroke-width="2" rx="8"/>
    <rect x="28" y="28" width="704" height="384" fill="none" stroke="#BAE6FD" stroke-width="1" rx="6"/>
    <text x="380" y="72" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="700" fill="#0F172A">ỦY BAN NHÂN DÂN TP. HỒ CHÍ MINH — SỞ Y TẾ</text>
    <line x1="250" y1="84" x2="510" y2="84" stroke="#0284C7" stroke-width="1.5"/>
    <text x="380" y="132" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="#0284C7">GIẤY PHÉP HOẠT ĐỘNG</text>
    <text x="380" y="158" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="600" fill="#475569">KHÁM BỆNH, CHỮA BỆNH (BẢN MẪU TRÌNH DIỄN)</text>
    <text x="380" y="206" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" fill="#0F172A">Số giấy phép: 08412/HCM-GPHĐ  ·  Mã cơ sở: 79045</text>
    <text x="380" y="242" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#0F172A">PHÒNG KHÁM &amp; NHÀ THUỐC AEGISRX — CƠ SỞ 1</text>
    <text x="380" y="274" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="#475569">128 Nguyễn Thị Minh Khai, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh</text>
    <text x="380" y="308" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="#475569">Nhà thuốc đạt chuẩn GPP: 3215/ĐKKDD-HCM</text>
    <rect x="275" y="336" width="210" height="44" fill="#F0F9FF" stroke="#0284C7" stroke-width="1.5" rx="22"/>
    <text x="380" y="364" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="700" fill="#15803D">✓ ĐÃ XÁC THỰC MẪU</text>
  </svg>`,
)}`;

export function getDefaultClinicLegalProfile(): ClinicLegalProfile {
  return {
    verification_status: "VERIFIED",
    operating_license_number: "08412/HCM-GPHĐ",
    facility_code: "79045",
    gpp_certificate_number: "3215/ĐKKDD-HCM",
    pharmacist_certificate_number: "05918/CCHN-D-SYT-HCM",
    issuing_authority: "Sở Y tế TP. Hồ Chí Minh",
    license_image_data_url: DEFAULT_LICENSE_SVG,
    doctors: [
      {
        id: "doc-minh-hoang",
        full_name: "BS.CKI Nguyễn Minh Hoàng",
        specialty: "Nội tổng quát - Tim mạch",
        license_number: "004518/HCM-CCHN",
        is_active: true,
      },
      {
        id: "doc-thao-vy",
        full_name: "BS. Trần Thảo Vy",
        specialty: "Nhi khoa - Nội tiết",
        license_number: "007892/HCM-CCHN",
        is_active: true,
      },
    ],
  };
}

function normalizeDoctors(raw: unknown, fallback: ClinicDoctor[]): ClinicDoctor[] {
  if (!Array.isArray(raw) || raw.length === 0) return fallback;
  const result: ClinicDoctor[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const d = item as Record<string, unknown>;
    if (typeof d.full_name !== "string" || !d.full_name.trim()) continue;
    if (typeof d.license_number !== "string" || !d.license_number.trim()) continue;
    result.push({
      id:
        typeof d.id === "string" && d.id.trim()
          ? d.id.trim()
          : `doc-${result.length + 1}`,
      full_name: d.full_name.trim(),
      specialty:
        typeof d.specialty === "string" && d.specialty.trim()
          ? d.specialty.trim()
          : "Đa khoa",
      license_number: d.license_number.trim(),
      is_active: d.is_active !== false,
    });
  }
  return result.length > 0 ? result : fallback;
}

export async function getClinicLegalProfile(
  db: SupabaseClient,
  clinicId: string,
): Promise<ClinicLegalProfile> {
  const defaults = getDefaultClinicLegalProfile();

  const { data, error } = await db
    .from("audit_logs")
    .select("payload")
    .eq("clinic_id", clinicId)
    .eq("entity_type", CLINIC_LEGAL_ENTITY_TYPE)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle<{ payload: Record<string, unknown> | null }>();

  if (error || !data?.payload || typeof data.payload !== "object") {
    return defaults;
  }

  const p = data.payload;
  return {
    verification_status:
      p.verification_status === "PENDING" ? "PENDING" : "VERIFIED",
    operating_license_number:
      typeof p.operating_license_number === "string"
        ? p.operating_license_number
        : defaults.operating_license_number,
    facility_code:
      typeof p.facility_code === "string"
        ? p.facility_code
        : defaults.facility_code,
    gpp_certificate_number:
      typeof p.gpp_certificate_number === "string"
        ? p.gpp_certificate_number
        : defaults.gpp_certificate_number,
    pharmacist_certificate_number:
      typeof p.pharmacist_certificate_number === "string"
        ? p.pharmacist_certificate_number
        : defaults.pharmacist_certificate_number,
    issuing_authority:
      typeof p.issuing_authority === "string"
        ? p.issuing_authority
        : defaults.issuing_authority,
    license_image_data_url:
      typeof p.license_image_data_url === "string" &&
      p.license_image_data_url.length > 0
        ? p.license_image_data_url
        : defaults.license_image_data_url,
    doctors: normalizeDoctors(p.doctors, defaults.doctors),
  };
}

export async function saveClinicLegalProfile(
  clinicId: string,
  actorEmail: string,
  profile: ClinicLegalProfile,
  actionName = "CLINIC_LEGAL_UPDATED",
): Promise<void> {
  await appendAuditLog(
    clinicId,
    actorEmail,
    actionName,
    CLINIC_LEGAL_ENTITY_TYPE,
    clinicId,
    profile as unknown as Json,
  );
}
