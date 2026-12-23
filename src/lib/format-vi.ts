/**
 * Hàm định dạng số, tiền tệ và ngày giờ xác định (không phụ thuộc locale trình duyệt)
 * để đảm bảo không bao giờ xảy ra lệch Hydration giữa Server và Client.
 */

export function formatNumberVi(value: number): string {
  const num = Number.isFinite(value) ? Math.round(value) : 0;
  const isNegative = num < 0;
  const absStr = String(Math.abs(num));
  const grouped = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return isNegative ? `-${grouped}` : grouped;
}

export function formatVnd(amount: number): string {
  return `${formatNumberVi(Math.round(Number(amount) || 0))} ₫`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatDateVi(dateOrIso: string | null | undefined): string {
  if (!dateOrIso) return "—";
  const trimmed = dateOrIso.trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    return `${dateOnlyMatch[3]}/${dateOnlyMatch[2]}/${dateOnlyMatch[1]}`;
  }

  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return trimmed;
  const vnDate = new Date(ms + 7 * 60 * 60 * 1000);
  return `${pad2(vnDate.getUTCDate())}/${pad2(vnDate.getUTCMonth() + 1)}/${vnDate.getUTCFullYear()}`;
}

export function formatDateTimeVi(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const vnDate = new Date(ms + 7 * 60 * 60 * 1000);
  return `${pad2(vnDate.getUTCHours())}:${pad2(vnDate.getUTCMinutes())} · ${pad2(vnDate.getUTCDate())}/${pad2(vnDate.getUTCMonth() + 1)}/${vnDate.getUTCFullYear()}`;
}

export function translateAuditActionVi(action: string): string {
  const map: Record<string, string> = {
    CLINIC_INITIALIZED: "Khởi tạo cơ sở và dữ liệu mẫu",
    CLINIC_UPDATED: "Cập nhật thông tin cơ sở & thanh toán",
    CLINIC_LEGAL_UPDATED: "Cập nhật hồ sơ pháp lý & danh sách bác sĩ",
    CLINIC_VERIFICATION_TOGGLED: "Thay đổi trạng thái xác minh giấy phép",
    BATCH_CREATED: "Nhập lô thuốc mới vào kho",
    BATCH_DEDUCTED: "Xuất lẻ số lượng lô thuốc",
    PATIENT_CREATED: "Thêm hồ sơ bệnh nhân mới",
    PATIENT_UPDATED: "Cập nhật hồ sơ bệnh nhân",
    PRESCRIPTION_CREATED: "Lập đơn thuốc mới",
    PRESCRIPTION_DISPENSED: "Xuất đơn thuốc (ưu tiên lô sắp hết hạn)",
    PRESCRIPTION_DISPENSED_OVERRIDE:
      "Xuất đơn có cảnh báo (bác sĩ đã xác nhận trách nhiệm)",
    PRESCRIPTION_CANCELLED: "Hủy đơn thuốc & hoàn trả tồn kho",
    PRESCRIPTION_UPDATED: "Sửa đơn thuốc & đồng bộ lại lịch nhắc",
    DRUG_PHARMACIST_REVIEWED: "Dược sĩ thẩm định thông tin thuốc",
    REMINDER_CONSENT_UPDATED: "Cập nhật đồng ý nhận nhắc uống thuốc",
    DOCTOR_PASS_CREATED: "Cấp mã xem đơn tạm (15 phút)",
    DOCTOR_PASS_ISSUED: "Cấp mã xem đơn tạm (15 phút)",
    DOCTOR_PASS_VERIFIED: "Mở xem đơn bằng mã tạm",
    DOCTOR_PASS_SELF_DESTRUCTED:
      "Mã xem đơn tạm tự hủy do nhập sai quá số lần",
    API_KEY_CREATED: "Tạo khóa kết nối chia sẻ dữ liệu",
    API_KEY_REVOKED: "Thu hồi khóa kết nối",
    FHIR_BUNDLE_EXPORTED: "Xuất dữ liệu đơn thuốc chuẩn liên thông y tế",
    STRESS_TEST_EXECUTED: "Kiểm tra trừ kho đồng thời",
    FEFO_STRESS_TEST_EXECUTED: "Kiểm tra trừ kho đồng thời nhiều luồng",
    DEMO_ACTIVITY_SEEDED: "Nạp dữ liệu hoạt động mẫu 7 ngày",
    CDSS_TRIAGE_REVIEW_CONFIRMED:
      "Bác sĩ xác nhận tóm tắt CDSS, Triage & rà soát xét nghiệm",
    IOT_TELEMETRY_FILTERED_SYNC:
      "Đồng bộ sinh hiệu IoT sau bộ lọc nhiễu chống báo động giả",
    DR_BACKUP_RESTORE_DRILL_COMPLETED:
      "Hoàn tất diễn tập sao lưu & phục hồi thảm họa (DR Drill)",
    UNIFIED_MED_OUTSIDE_ADDED:
      "Thêm thuốc mua ngoài vào Danh sách thuốc hợp nhất (FMK)",
    UNIFIED_MED_DISCONTINUED:
      "Đánh dấu Đã ngưng thuốc trong Danh sách thuốc hợp nhất (FMK)",
    UNIFIED_MED_REACTIVATED:
      "Kích hoạt lại thuốc đang uống trong Danh sách thuốc hợp nhất",
    QR_PRESCRIPTION_VERIFIED_DISPENSED:
      "Nhà thuốc quét QR xác thực & khóa cấp phát đơn (chống cấp trùng)",
    ADR_YELLOW_CARD_REPORTED:
      "Ghi nhận báo cáo phản ứng có hại của thuốc (ADR / Yellow Card)",
    ADR_YELLOW_CARD_CONFIRMED_ALLERGY_SYNCED:
      "Bác sĩ xác nhận ADR & tự động cập nhật hoạt chất vào mục Dị ứng",
    ADR_YELLOW_CARD_REVIEWED:
      "Bác sĩ hoàn tất thẩm định báo cáo phản ứng có hại (ADR)",
  };
  return map[action] ?? action;
}

export function shortenCode(text: string, head = 8, tail = 6): string {
  if (text.length <= head + tail + 1) return text;
  return `${text.slice(0, head)}…${text.slice(-tail)}`;
}
