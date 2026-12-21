import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  Printer,
  ShieldAlert,
} from "lucide-react";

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
    return (
      <span className="badge border-border bg-bg-subtle text-ink-muted">
        <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Đã hủy</span>
      </span>
    );
  }
  if (row.safetyStatus === "CRITICAL_OVERRIDE") {
    return (
      <span className="badge badge-critical">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Nguy hiểm (Đã xác nhận)</span>
      </span>
    );
  }
  if (row.safetyStatus === "WARNING") {
    return (
      <span className="badge badge-warning">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Cần lưu ý</span>
      </span>
    );
  }
  return (
    <span className="badge badge-safe">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>An toàn</span>
    </span>
  );
}

export function RecentPrescriptionsCard({
  rows,
  errorMessage,
}: {
  rows: RecentPrescriptionRow[];
  errorMessage?: string;
}) {
  return (
    <section
      aria-labelledby="recent-prescriptions-heading"
      className="card overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-highlight/70 px-5 py-4">
        <div>
          <h2
            id="recent-prescriptions-heading"
            className="text-base font-bold text-ink"
          >
            Đơn thuốc gần đây &amp; Trạng thái kiểm duyệt
          </h2>
          <p className="text-xs text-ink-muted">
            6 đơn mới nhất kèm kết quả kiểm tra an toàn thuốc.
          </p>
        </div>
        <Link
          href="/dashboard/prescribe"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-primary-accessible hover:bg-surface-highlight"
        >
          <span>Xem tất cả đơn</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>

      {errorMessage ? (
        <div className="flex flex-col items-center justify-center px-5 py-10 text-center text-critical-fg">
          <AlertCircle className="h-7 w-7" aria-hidden />
          <p className="mt-2 text-sm font-semibold">
            Không tải được danh sách đơn thuốc
          </p>
          <p className="mt-1 text-xs text-ink-muted">{errorMessage}</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
          <FilePlus2 className="h-7 w-7 text-primary-accessible" aria-hidden />
          <p className="mt-2 text-sm font-semibold text-ink">
            Chưa có đơn thuốc nào
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Tạo đơn thuốc đầu tiên để hệ thống tự động kiểm tra an toàn và trừ
            kho lô cận hạn.
          </p>
          <Link href="/dashboard/prescribe" className="btn-primary mt-4 text-xs">
            <FilePlus2 className="h-4 w-4" aria-hidden />
            <span>Kê đơn mới</span>
          </Link>
        </div>
      ) : (
        <>
          {/* Giao diện thẻ gọn trên điện thoại (< 768px) — không cuộn ngang */}
          <ul className="divide-y divide-border md:hidden">
            {rows.map((row) => (
              <li key={row.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">
                      {row.patientName}
                    </p>
                    <p className="mt-0.5 font-mono text-xs font-semibold text-primary-accessible">
                      {row.code}
                    </p>
                  </div>
                  <StatusBadge row={row} />
                </div>

                <div className="space-y-1 text-xs text-ink-muted">
                  <p>
                    <span className="font-medium text-ink">Chẩn đoán:</span>{" "}
                    {row.diagnosis || "—"}
                  </p>
                  <p>
                    <span className="font-medium text-ink">Bác sĩ kê:</span>{" "}
                    {row.doctorName} · {formatDateTimeVi(row.timeIso)}
                  </p>
                </div>

                {row.shareToken ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link
                      href={`/p/${row.shareToken}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-white px-3 py-2 text-xs font-semibold text-ink hover:border-primary-accessible hover:bg-surface-highlight hover:text-primary-accessible"
                    >
                      <span>Sổ thuốc</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                    <Link
                      href={`/p/${row.shareToken}?print=1`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-bg-subtle"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden />
                      <span>In đơn</span>
                    </Link>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>

          {/* Bảng chuẩn trên tablet & desktop (>= 768px) */}
          <div className="hidden md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-bg-subtle text-xs font-semibold text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Mã đơn</th>
                  <th className="px-4 py-3">Bệnh nhân</th>
                  <th className="hidden px-4 py-3 lg:table-cell">Bác sĩ kê</th>
                  <th className="hidden px-4 py-3 xl:table-cell">Chẩn đoán</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-surface-highlight/50"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-bold text-primary-accessible">
                      {row.code}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">
                      <div>{row.patientName}</div>
                      <div className="mt-0.5 text-xs font-normal text-ink-muted lg:hidden">
                        {row.doctorName}
                      </div>
                    </td>
                    <td className="hidden px-4 py-3 text-xs text-ink-muted lg:table-cell">
                      {row.doctorName}
                    </td>
                    <td className="hidden max-w-[240px] truncate px-4 py-3 text-xs text-ink-muted xl:table-cell">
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
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-border-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-primary-accessible hover:bg-surface-highlight hover:text-primary-accessible"
                            >
                              <span>Sổ thuốc</span>
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                            </Link>
                            <Link
                              href={`/p/${row.shareToken}?print=1`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-border-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-bg-subtle"
                            >
                              <Printer className="h-3.5 w-3.5" aria-hidden />
                              <span>In đơn</span>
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
        </>
      )}
    </section>
  );
}
