"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";

import type { ClinicDoctor, ClinicLegalProfile } from "@/lib/clinic-legal";
import type { Clinic } from "@/lib/types";

import { ClinicLegalForm } from "./clinic-legal-form";
import { DoctorRosterCard } from "./doctor-roster-card";

interface ClinicProfileClientProps {
  initialClinic: Clinic;
  initialLegalProfile: ClinicLegalProfile;
}

export function ClinicProfileClient({
  initialClinic,
  initialLegalProfile,
}: ClinicProfileClientProps) {
  const router = useRouter();
  const [name, setName] = useState(initialClinic.name);
  const [address, setAddress] = useState(initialClinic.address ?? "");
  const [phone, setPhone] = useState(initialClinic.phone ?? "");
  const [legal, setLegal] = useState<ClinicLegalProfile>(initialLegalProfile);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const persistProfile = async (
    nextLegal: ClinicLegalProfile,
    isToggle: boolean,
  ) => {
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch("/api/clinic-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          address,
          phone,
          ...nextLegal,
          is_verification_toggle: isToggle,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error ?? "Không thể lưu hồ sơ pháp lý.",
        });
      } else {
        setLegal(data.legalProfile as ClinicLegalProfile);
        setBanner({
          type: "ok",
          text: isToggle
            ? nextLegal.verification_status === "VERIFIED"
              ? "Đã bật trạng thái Đã xác thực. Phòng khám có thể kê đơn và xuất kho."
              : "Đã chuyển sang Chờ xác minh. Hệ thống đã khóa xuất đơn và xuất kho."
            : "Đã lưu hồ sơ pháp lý và danh sách bác sĩ thành công.",
        });
        router.refresh();
      }
    } catch {
      setBanner({
        type: "err",
        text: "Lỗi kết nối khi lưu hồ sơ pháp lý.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddDoctor = (doctor: ClinicDoctor) => {
    setLegal((prev) => ({
      ...prev,
      doctors: [...prev.doctors, doctor],
    }));
  };

  const handleToggleDoctorActive = (id: string) => {
    setLegal((prev) => {
      const activeCount = prev.doctors.filter((d) => d.is_active).length;
      return {
        ...prev,
        doctors: prev.doctors.map((d) => {
          if (d.id !== id) return d;
          if (d.is_active && activeCount <= 1) return d;
          return { ...d, is_active: !d.is_active };
        }),
      };
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Hồ sơ pháp lý &amp; Bác sĩ
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Xác thực giấy phép hoạt động của phòng khám và danh sách bác sĩ đủ
            điều kiện kê đơn để bảo vệ an toàn cho người bệnh.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => persistProfile(legal, false)}
          className="btn-primary shrink-0 px-5 py-2.5 text-sm disabled:opacity-60"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Đang lưu...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" aria-hidden />
              Lưu hồ sơ pháp lý
            </>
          )}
        </button>
      </div>

      {banner ? (
        <div
          role={banner.type === "err" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm font-medium ${
            banner.type === "ok"
              ? "border-[#bbf7d0] bg-safe-bg text-safe-fg"
              : "border-[#fecaca] bg-critical-bg text-critical-fg"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          )}
          <span>{banner.text}</span>
        </div>
      ) : null}

      <ClinicLegalForm
        name={name}
        address={address}
        phone={phone}
        legal={legal}
        saving={saving}
        onChangeBasic={(field, value) => {
          if (field === "name") setName(value);
          else if (field === "address") setAddress(value);
          else setPhone(value);
        }}
        onChangeLegal={(field, value) =>
          setLegal((prev) => ({ ...prev, [field]: value }))
        }
        onToggleVerificationDemo={() => {
          const next: ClinicLegalProfile = {
            ...legal,
            verification_status:
              legal.verification_status === "VERIFIED" ? "PENDING" : "VERIFIED",
          };
          setLegal(next);
          void persistProfile(next, true);
        }}
      />

      <DoctorRosterCard
        doctors={legal.doctors}
        onAddDoctor={handleAddDoctor}
        onToggleDoctorActive={handleToggleDoctorActive}
      />

      <p className="text-xs text-ink-muted">
        Sau khi thêm hoặc thay đổi trạng thái bác sĩ, nhớ bấm nút{" "}
        <strong className="text-ink">&ldquo;Lưu hồ sơ pháp lý&rdquo;</strong>{" "}
        ở góc trên phải để lưu vào hệ thống.
      </p>
    </div>
  );
}
