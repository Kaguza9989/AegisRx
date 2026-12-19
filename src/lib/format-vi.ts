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
    PRESCRIPTION_CANCELLED: "Hủy đơn thuốc & hoàn trả tồn kho",
    DOCTOR_PASS_CREATED: "Cấp mã xem đơn tạm (15 phút)",
    DOCTOR_PASS_ISSUED: "Cấp mã xem đơn tạm (15 phút)",
    DOCTOR_PASS_VERIFIED: "Mở xem đơn bằng mã tạm",
    API_KEY_CREATED: "Tạo khóa kết nối chia sẻ dữ liệu",
    API_KEY_REVOKED: "Thu hồi khóa kết nối",
    STRESS_TEST_EXECUTED: "Kiểm tra trừ kho đồng thời",
  };
  return map[action] ?? action;
}

export function shortenCode(text: string, head = 8, tail = 6): string {
  if (text.length <= head + tail + 1) return text;
  return `${text.slice(0, head)}…${text.slice(-tail)}`;
}
