import { formatDateVi, formatVnd } from "@/lib/format-vi";
import type { PrescriptionMeta } from "@/lib/prescription-meta";
import type { Clinic, Patient, Prescription } from "@/lib/types";

export interface PrintableDrugItem {
  id: string;
  brand_name: string;
  unit: string;
  quantity: number;
  dose_units_per_take: number;
  doses_per_day: number;
  days_supply: number;
  morning_dose: number;
  noon_dose: number;
  evening_dose: number;
  meal_instruction: string;
}

interface PrintablePrescriptionSheetProps {
  clinic: Clinic | null;
  operatingLicenseNumber: string;
  patient: Patient | null;
  currentYear: number;
  prescription: Prescription;
  meta: PrescriptionMeta;
  items: PrintableDrugItem[];
  pillboxAbsoluteUrl: string;
}

export function PrintablePrescriptionSheet({
  clinic,
  operatingLicenseNumber,
  patient,
  currentYear,
  prescription,
  meta,
  items,
  pillboxAbsoluteUrl,
}: PrintablePrescriptionSheetProps) {
  const age =
    patient?.birth_year && patient.birth_year > 1900
      ? currentYear - patient.birth_year
      : null;

  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(pillboxAbsoluteUrl)}`;

  return (
    <section
      aria-label="Mẫu in đơn thuốc chuẩn"
      className="hidden bg-white text-ink print:block print:p-4"
    >
      {/* Đầu trang phòng khám */}
      <div className="flex items-start justify-between border-b-2 border-ink pb-3">
        <div>
          <p className="text-base font-bold uppercase text-ink">
            {clinic?.name ?? "Phòng khám & Nhà thuốc AegisRx"}
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            Địa chỉ: {clinic?.address || "TP. Hồ Chí Minh"}
          </p>
          <p className="text-xs text-ink-muted">
            Điện thoại: {clinic?.phone || "—"} · Giấy phép hoạt động:{" "}
            <strong className="font-mono text-ink">
              {operatingLicenseNumber}
            </strong>
          </p>
        </div>

        <div className="text-right">
          <p className="text-xs font-semibold uppercase text-ink-muted">
            Mã đơn thuốc
          </p>
          <p className="font-mono text-sm font-bold text-ink">
            {prescription.code}
          </p>
          <p className="text-[11px] text-ink-muted">
            Ngày kê: {formatDateVi(prescription.dispensed_at ?? prescription.created_at)}
          </p>
        </div>
      </div>

      <h1 className="mt-4 text-center text-xl font-bold uppercase tracking-wide text-ink">
        Đơn thuốc
      </h1>

      {/* Thông tin bệnh nhân */}
      <div className="mt-4 space-y-1.5 text-sm">
        <div className="flex flex-wrap justify-between gap-2">
          <p>
            Họ và tên: <strong>{patient?.full_name ?? "—"}</strong>
          </p>
          <p>
            Tuổi: <strong>{age !== null ? `${age} tuổi` : "—"}</strong> · Cân
            nặng:{" "}
            <strong>
              {patient?.weight_kg ? `${patient.weight_kg} kg` : "—"}
            </strong>
          </p>
        </div>
        <p>
          Chẩn đoán bệnh:{" "}
          <strong>
            {prescription.diagnosis_note || "Theo chỉ định của bác sĩ"}
          </strong>
        </p>
      </div>

      {/* Bảng thuốc Sáng - Trưa - Tối */}
      <table className="mt-4 w-full border-collapse border border-ink text-left text-xs">
        <thead>
          <tr className="bg-bg-subtle">
            <th className="border border-ink px-2 py-2 text-center">STT</th>
            <th className="border border-ink px-2.5 py-2">Tên thuốc</th>
            <th className="border border-ink px-2 py-2 text-center">Số lượng</th>
            <th className="border border-ink px-1.5 py-2 text-center">Sáng</th>
            <th className="border border-ink px-1.5 py-2 text-center">Trưa</th>
            <th className="border border-ink px-1.5 py-2 text-center">Tối</th>
            <th className="border border-ink px-2.5 py-2">Cách uống</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item.id}>
              <td className="border border-ink px-2 py-2 text-center">
                {idx + 1}
              </td>
              <td className="border border-ink px-2.5 py-2 font-semibold">
                {item.brand_name}
              </td>
              <td className="border border-ink px-2 py-2 text-center font-mono">
                {item.quantity} {item.unit}
              </td>
              <td className="border border-ink px-1.5 py-2 text-center font-mono">
                {item.morning_dose > 0 ? item.morning_dose : "—"}
              </td>
              <td className="border border-ink px-1.5 py-2 text-center font-mono">
                {item.noon_dose > 0 ? item.noon_dose : "—"}
              </td>
              <td className="border border-ink px-1.5 py-2 text-center font-mono">
                {item.evening_dose > 0 ? item.evening_dose : "—"}
              </td>
              <td className="border border-ink px-2.5 py-2">
                {item.meal_instruction}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-2 text-right text-xs">
        Tổng tiền thuốc tham khảo:{" "}
        <strong className="font-mono">
          {formatVnd(Number(prescription.total_amount))}
        </strong>
      </p>

      {/* Lời dặn & Ngày hẹn tái khám */}
      <div className="mt-4 space-y-1.5 border border-ink p-3 text-xs">
        <p className="font-bold uppercase">Lời dặn của bác sĩ:</p>
        <p className="whitespace-pre-line leading-5">
          {prescription.counseling_note ||
            "Uống thuốc đúng giờ, đủ liều. Tái khám hoặc liên hệ phòng khám nếu có dấu hiệu bất thường."}
        </p>
        <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-2">
          <p>
            <strong>Hạn mua đơn thuốc:</strong>{" "}
            {meta.valid_until_date ? formatDateVi(meta.valid_until_date) : "—"}
          </p>
          <p>
            <strong>Ngày hẹn tái khám:</strong>{" "}
            {meta.follow_up_date
              ? formatDateVi(meta.follow_up_date)
              : "Theo diễn biến bệnh"}
          </p>
        </div>
      </div>

      {/* Chữ ký bác sĩ & Mã QR Sổ thuốc */}
      <div className="mt-6 flex items-end justify-between">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrImageUrl}
            width={100}
            height={100}
            alt="Mã quét mở sổ thuốc trên điện thoại"
            className="h-24 w-24 border border-ink p-1"
          />
          <div className="max-w-[200px] text-[11px] leading-4 text-ink-muted">
            <p className="font-bold text-ink">Quét mã xem Sổ thuốc</p>
            <p>
              Mở trên điện thoại để nghe đọc giờ uống và đánh dấu &ldquo;Đã
              uống&rdquo; mỗi ngày.
            </p>
          </div>
        </div>

        <div className="text-center text-xs">
          <p className="italic text-ink-muted">
            Ngày {formatDateVi(prescription.dispensed_at ?? prescription.created_at)}
          </p>
          <p className="mt-1 font-bold uppercase">Bác sĩ kê đơn</p>
          <div className="h-14" />
          <p className="text-sm font-bold text-ink">{meta.doctor_name}</p>
          <p className="font-mono text-[11px] text-ink-muted">
            Số giấy phép hành nghề: {meta.doctor_license_number}
          </p>
        </div>
      </div>
    </section>
  );
}
