"use client";

import { useState } from "react";
import { Plus, Stethoscope, UserCheck } from "lucide-react";

import type { ClinicDoctor } from "@/lib/clinic-legal";

interface DoctorRosterCardProps {
  doctors: ClinicDoctor[];
  onAddDoctor: (doctor: ClinicDoctor) => void;
  onToggleDoctorActive: (id: string) => void;
}

export function DoctorRosterCard({
  doctors,
  onAddDoctor,
  onToggleDoctorActive,
}: DoctorRosterCardProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [fullName, setFullName] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = () => {
    if (fullName.trim().length < 2) {
      setFormError("Vui lòng nhập họ tên bác sĩ.");
      return;
    }
    if (specialty.trim().length < 2) {
      setFormError("Vui lòng nhập chuyên khoa.");
      return;
    }
    if (licenseNumber.trim().length < 3) {
      setFormError("Vui lòng nhập số giấy phép hành nghề.");
      return;
    }

    onAddDoctor({
      id: `doc-${Date.now()}`,
      full_name: fullName.trim(),
      specialty: specialty.trim(),
      license_number: licenseNumber.trim().toUpperCase(),
      is_active: true,
    });

    setFullName("");
    setSpecialty("");
    setLicenseNumber("");
    setFormError(null);
    setShowAddForm(false);
  };

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-bg-subtle px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Stethoscope className="h-4 w-4 text-primary" aria-hidden />
          <div>
            <h2 className="text-sm font-bold text-ink">
              Danh sách Bác sĩ phụ trách kê đơn
            </h2>
            <p className="text-xs text-ink-muted">
              Tên bác sĩ và số giấy phép hành nghề sẽ được in trên từng đơn thuốc
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border-accent bg-surface-highlight px-3 py-1.5 text-xs font-semibold text-primary hover:bg-accent"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Thêm bác sĩ mới
        </button>
      </div>

      {showAddForm ? (
        <div className="border-b border-border bg-surface-highlight/60 px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Họ và tên bác sĩ
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="VD: BS. Lê Quốc Dũng"
                className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Chuyên khoa
              </label>
              <input
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="VD: Tai Mũi Họng"
                className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-muted">
                Số Giấy phép hành nghề
              </label>
              <input
                type="text"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                placeholder="VD: 012345/HCM-CCHN"
                className="w-full rounded-md border border-border bg-bg px-3 py-2 font-mono text-sm text-ink"
              />
            </div>
          </div>

          {formError ? (
            <p className="mt-2 text-xs font-semibold text-critical-fg">
              {formError}
            </p>
          ) : null}

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setFormError(null);
              }}
              className="rounded-md border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="btn-primary px-4 py-1.5 text-xs"
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden />
              Thêm vào danh sách
            </button>
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-bg-subtle text-xs font-semibold text-ink-muted">
            <tr>
              <th className="px-5 py-3">Họ và tên bác sĩ</th>
              <th className="px-4 py-3">Chuyên khoa</th>
              <th className="px-4 py-3">Số Giấy phép hành nghề</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-5 py-3 text-right">Cập nhật</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {doctors.map((doc) => (
              <tr key={doc.id} className="hover:bg-bg-subtle/60">
                <td className="px-5 py-3.5 font-semibold text-ink">
                  {doc.full_name}
                </td>
                <td className="px-4 py-3.5 text-ink-muted">{doc.specialty}</td>
                <td className="px-4 py-3.5 font-mono text-xs font-semibold text-primary">
                  {doc.license_number}
                </td>
                <td className="px-4 py-3.5">
                  <span
                    className={`badge ${
                      doc.is_active ? "badge-safe" : "badge-warning"
                    }`}
                  >
                    {doc.is_active ? "Đang làm việc" : "Tạm nghỉ"}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-right">
                  <button
                    type="button"
                    onClick={() => onToggleDoctorActive(doc.id)}
                    className="rounded-md border border-border bg-bg px-2.5 py-1 text-xs font-semibold text-ink-muted hover:bg-bg-subtle hover:text-ink"
                  >
                    {doc.is_active ? "Đặt tạm nghỉ" : "Kích hoạt lại"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
