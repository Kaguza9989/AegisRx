import Link from "next/link";
import { ArrowRight, ExternalLink, Printer } from "lucide-react";

import { formatDateTimeVi } from "@/lib/format-vi";
import type { PrescriptionMeta } from "@/lib/prescription-meta";
import type { Prescription } from "@/lib/types";

export interface RecentPrescriptionRow {
  id: string;
  code: string;
  patientName: string;
  doctorName: string;
  diagnosis: string;
  status: Prescription["status"];
  safetyStatus: Prescription["safety_status"];
  shareToken: string | null;
  timeIso: string;
}

export function toRecentRow(
  rx: Prescription,
  patientName: string,
  meta: PrescriptionMeta,
): RecentPrescriptionRow {
  return {
    id: rx.id,
    code: rx.code,
    patientName,
    doctorName: meta.doctor_name,
    diagnosis: rx.diagnosis_note ?? "",
    status: rx.status,
    safetyStatus: rx.safety_status,
    shareToken: rx.share_token,
    timeIso: rx.dispensed_at ?? rx.created_at,
  };
}

function StatusBadge({ row }: { row: RecentPrescriptionRow }) {
  if (row.status === "CANCELLED") {
    return <span className="badge border-border bg-bg-subtle text-ink-muted">Đã hủy</span>;
  }
  if (row.safetyStatus === "CRITICAL_OVERRIDE") {
    return <span className="badge badge-critical">Đã chặn</span>;
  }
  if (row.safetyStatus === "WARNING") {
    return <span className="badge badge-warning">Cần lưu ý</span>;
  }
  return <span className="badge badge-safe">An toàn</span>;
}

export function RecentPrescriptionsCard({
  rows,
}: {
  rows: RecentPrescriptionRow[];
}) {
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-highlight/70 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-ink">
            Đơn thuốc gần đây &amp; Trạng thái kiểm duyệt
          </h2>
          <p className="text-xs text-ink-muted">
            6 đơn mới nhất kèm kết quả kiểm tra an toàn thuốc của hệ thống.
          </p>
        </div>
        <Link
          href="/dashboard/prescribe"
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover"
        >
          Xem tất cả đơn
          <ArrowRight className="h-3 w-3" aria-hidden />
        </Link>
      </div>

      {rows.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-ink-muted">
          Chưa có đơn thuốc nào. Bấm &ldquo;Kê đơn mới&rdquo; để bắt đầu.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-border bg-bg-subtle/80 text-xs font-semibold text-ink-muted">
              <tr>
                <th className="px-4 py-3">Mã đơn</th>
                <th className="px-4 py-3">Bệnh nhân</th>
                <th className="px-4 py-3">Bác sĩ kê</th>
                <th className="px-4 py-3">Chẩn đoán</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-surface-highlight/60">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-bold text-primary">
                    {row.code}
                  </td>
                  <td className="px-4 py-3 font-semibold text-ink">
                    {row.patientName}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-muted">
                    {row.doctorName}
                  </td>
                  <td className="max-w-[220px] truncate px-4 py-3 text-xs text-ink-muted">
                    {row.diagnosis || "—"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge row={row} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted">
                    {formatDateTimeVi(row.timeIso)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      {row.shareToken ? (
                        <>
                          <Link
                            href={`/p/${row.shareToken}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-white px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary"
                          >
                            Sổ thuốc
                            <ExternalLink className="h-3 w-3" aria-hidden />
                          </Link>
                          <Link
                            href={`/p/${row.shareToken}?print=1`}
                            target="_blank"
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-white px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-bg-subtle"
                          >
                            <Printer className="h-3 w-3" aria-hidden />
                            In đơn
                          </Link>
                        </>
                      ) : (
                        <span className="text-xs text-ink-muted">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
