"use client";

import { useRef } from "react";
import { Building2, ImagePlus, ShieldAlert, ShieldCheck } from "lucide-react";

import type { ClinicLegalProfile } from "@/lib/clinic-legal";

interface ClinicLegalFormProps {
  name: string;
  address: string;
  phone: string;
  legal: ClinicLegalProfile;
  saving: boolean;
  onChangeBasic: (field: "name" | "address" | "phone", value: string) => void;
  onChangeLegal: <K extends keyof ClinicLegalProfile>(
    field: K,
    value: ClinicLegalProfile[K],
  ) => void;
  onToggleVerificationDemo: () => void;
}

export function ClinicLegalForm({
  name,
  address,
  phone,
  legal,
  saving,
  onChangeBasic,
  onChangeLegal,
  onToggleVerificationDemo,
}: ClinicLegalFormProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isVerified = legal.verification_status === "VERIFIED";

  const handleUploadLicenseImage = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert("Ảnh giấy phép quá lớn. Vui lòng chọn ảnh dưới 2MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onChangeLegal("license_image_data_url", reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-5">
      {/* Khung trạng thái xác minh + công tắc trình diễn */}
      <div
        className={`card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between ${
          isVerified
            ? "border-[#bbf7d0] bg-safe-bg/60"
            : "border-[#fecaca] bg-critical-bg/70"
        }`}
      >
        <div className="flex items-start gap-3">
          {isVerified ? (
            <ShieldCheck
              className="mt-0.5 h-6 w-6 shrink-0 text-safe-fg"
              aria-hidden
            />
          ) : (
            <ShieldAlert
              className="mt-0.5 h-6 w-6 shrink-0 text-critical-fg"
              aria-hidden
            />
          )}
          <div>
            <p
              className={`text-base font-bold ${
                isVerified ? "text-safe-fg" : "text-critical-fg"
              }`}
            >
              {isVerified
                ? "Đã xác thực giấy phép hoạt động"
                : "Chờ xác minh giấy phép — Đang khóa xuất đơn & xuất kho"}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {isVerified
                ? "Phòng khám được phép kê đơn, xuất thuốc và in đơn hợp lệ."
                : "Để ngăn phòng khám không phép hoạt động, hệ thống đã khóa cứng nút Xuất đơn thuốc và Xuất kho cho đến khi hoàn tất xác minh."}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={onToggleVerificationDemo}
          className={`shrink-0 rounded-md border px-4 py-2 text-xs font-bold transition-colors disabled:opacity-60 ${
            isVerified
              ? "border-[#fde68a] bg-warning-bg text-warning-fg hover:bg-[#fef3c7]"
              : "border-[#bbf7d0] bg-safe-bg text-safe-fg hover:bg-[#dcfce7]"
          }`}
        >
          Chế độ kiểm thử: {isVerified ? "Chuyển sang Chờ xác minh" : "Bật Đã duyệt giấy phép"}
        </button>
      </div>

      {/* Form thông tin pháp lý */}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-border bg-bg-subtle px-5 py-3.5">
          <Building2 className="h-4 w-4 text-primary" aria-hidden />
          <h2 className="text-sm font-bold text-ink">
            Thông tin pháp lý cơ sở khám chữa bệnh &amp; quầy thuốc
          </h2>
        </div>

        <div className="grid gap-5 p-5 lg:grid-cols-12">
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Tên phòng khám / nhà thuốc <span className="text-critical-fg">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => onChangeBasic("name", e.target.value)}
                className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Địa chỉ hoạt động
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => onChangeBasic("address", e.target.value)}
                className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Số điện thoại liên hệ
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => onChangeBasic("phone", e.target.value)}
                className="w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Cơ quan cấp phép
              </label>
              <input
                type="text"
                value={legal.issuing_authority}
                onChange={(e) =>
                  onChangeLegal("issuing_authority", e.target.value)
                }
                className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Số Giấy phép hoạt động (Sở Y tế cấp) *
              </label>
              <input
                type="text"
                required
                value={legal.operating_license_number}
                onChange={(e) =>
                  onChangeLegal("operating_license_number", e.target.value)
                }
                className="w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm font-semibold text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Mã cơ sở khám chữa bệnh *
              </label>
              <input
                type="text"
                required
                value={legal.facility_code}
                onChange={(e) => onChangeLegal("facility_code", e.target.value)}
                className="w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm font-semibold text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Số chứng nhận đạt chuẩn nhà thuốc (GPP)
              </label>
              <input
                type="text"
                value={legal.gpp_certificate_number}
                onChange={(e) =>
                  onChangeLegal("gpp_certificate_number", e.target.value)
                }
                placeholder="VD: 3215/ĐKKDD-HCM"
                className="w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Số chứng chỉ hành nghề dược
              </label>
              <input
                type="text"
                value={legal.pharmacist_certificate_number}
                onChange={(e) =>
                  onChangeLegal("pharmacist_certificate_number", e.target.value)
                }
                placeholder="VD: 05918/CCHN-D-SYT-HCM"
                className="w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          {/* Ảnh chụp giấy phép hoạt động */}
          <div className="flex flex-col lg:col-span-5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted">
                Ảnh chụp Giấy phép hoạt động
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-border-accent bg-surface-highlight px-2.5 py-1 text-xs font-semibold text-primary hover:bg-accent"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden />
                Tải ảnh mới
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadLicenseImage}
                className="hidden"
              />
            </div>

            <div className="flex flex-1 items-center justify-center overflow-hidden rounded-md border border-border bg-bg-subtle p-2">
              {legal.license_image_data_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={legal.license_image_data_url}
                  alt="Ảnh chụp giấy phép hoạt động của phòng khám"
                  width={760}
                  height={440}
                  className="max-h-64 w-full rounded object-contain"
                />
              ) : (
                <p className="py-12 text-xs text-ink-muted">
                  Chưa có ảnh chụp giấy phép hoạt động.
                </p>
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-ink-muted">
              Hỗ trợ ảnh chụp JPG/PNG dưới 2MB để người bệnh và cơ quan kiểm tra
              đối chiếu khi cần.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
