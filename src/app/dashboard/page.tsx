import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FilePlus2,
  Fingerprint,
  PackageX,
  ShieldAlert,
  Wallet,
} from "lucide-react";

import { getOrBootstrapClinic } from "@/lib/bootstrap-clinic";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { AuditLog, Drug, InventoryBatch, Prescription } from "@/lib/types";

function formatVnd(amount: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDateVi(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatDateTimeVi(isoStr: string): string {
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}

function shortenHash(hash: string): string {
  if (hash.length <= 16) return hash;
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`;
}

function diffDaysFromToday(expiryDateStr: string, todayStr: string): number {
  const expMs = Date.parse(`${expiryDateStr}T00:00:00Z`);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  return Math.round((expMs - todayMs) / (1000 * 60 * 60 * 24));
}

function translateAuditAction(action: string): string {
  const map: Record<string, string> = {
    CLINIC_INITIALIZED: "Khởi tạo cơ sở & dữ liệu mẫu",
    PRESCRIPTION_CREATED: "Tạo đơn thuốc mới",
    PRESCRIPTION_DISPENSED: "Xuất thuốc FEFO",
    PRESCRIPTION_CANCELLED: "Hủy đơn thuốc",
    BATCH_CREATED: "Nhập lô thuốc mới",
    BATCH_DEDUCTED: "Xuất lẻ lô thuốc",
    PATIENT_CREATED: "Thêm hồ sơ bệnh nhân",
    DOCTOR_PASS_CREATED: "Cấp mã PIN Doctor Pass",
    API_KEY_CREATED: "Tạo API Key liên thông",
  };
  return map[action] ?? action;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((idx) => (
          <div key={idx} className="card h-32 bg-bg p-5">
            <div className="h-3.5 w-32 rounded bg-bg-subtle" />
            <div className="mt-4 h-8 w-24 rounded bg-bg-subtle" />
            <div className="mt-3 h-3 w-40 rounded bg-bg-subtle" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="card h-72 bg-bg p-6 lg:col-span-7" />
        <div className="card h-72 bg-bg p-6 lg:col-span-5" />
      </div>
    </div>
  );
}

async function getWorkingDb() {
  const admin = createAdminClient();
  const probe = await admin.from("clinics").select("id").limit(1);
  if (!probe.error) {
    return admin;
  }
  return createClient();
}

async function DashboardOverviewData() {
  const boot = await getOrBootstrapClinic();
  if (!boot) {
    redirect("/login");
  }

  const { clinic, seededNow, dbError } = boot;

  // Mốc thời gian theo múi giờ Việt Nam (+07:00) — chỉ chạy lúc request bên trong Suspense
  const now = new Date();
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const todayStr = vnNow.toISOString().slice(0, 10);

  const vnIn30Days = new Date(vnNow.getTime());
  vnIn30Days.setUTCDate(vnIn30Days.getUTCDate() + 30);
  const in30DaysStr = vnIn30Days.toISOString().slice(0, 10);

  const startOfTodayIso = new Date(`${todayStr}T00:00:00+07:00`).toISOString();
  const vnTomorrow = new Date(vnNow.getTime());
  vnTomorrow.setUTCDate(vnTomorrow.getUTCDate() + 1);
  const tomorrowStr = vnTomorrow.toISOString().slice(0, 10);
  const startOfTomorrowIso = new Date(
    `${tomorrowStr}T00:00:00+07:00`,
  ).toISOString();

  let dispensedTodayCount = 0;
  let warningCount = 0;
  let criticalOverrideCount = 0;
  let nearExpiryCount = 0;
  let expiredCount = 0;
  let validInventoryValue = 0;
  let alertBatches: Array<
    Pick<
      InventoryBatch,
      "id" | "drug_id" | "batch_number" | "expiry_date" | "quantity_remaining"
    > & {
      drugCode: string;
      drugName: string;
      unit: string;
      daysLeft: number;
    }
  > = [];
  let recentAudits: AuditLog[] = [];

  if (!dbError) {
    const db = await getWorkingDb();

    const [
      dispensedTodayRes,
      safetyPrescriptionsRes,
      batchesRes,
      auditsRes,
    ] = await Promise.all([
      db
        .from("prescriptions")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", clinic.id)
        .eq("status", "DISPENSED")
        .gte("dispensed_at", startOfTodayIso)
        .lt("dispensed_at", startOfTomorrowIso),
      db
        .from("prescriptions")
        .select("id, safety_status")
        .eq("clinic_id", clinic.id)
        .in("safety_status", ["WARNING", "CRITICAL_OVERRIDE"]),
      db
        .from("inventory_batches")
        .select(
          "id, drug_id, batch_number, expiry_date, quantity_remaining, cost_price",
        )
        .eq("clinic_id", clinic.id)
        .gt("quantity_remaining", 0)
        .order("expiry_date", { ascending: true }),
      db
        .from("audit_logs")
        .select(
          "id, clinic_id, actor_label, action, entity_type, entity_id, payload, prev_hash, record_hash, created_at",
        )
        .eq("clinic_id", clinic.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(5),
    ]);

    dispensedTodayCount = dispensedTodayRes.count ?? 0;

    const safetyList = (safetyPrescriptionsRes.data ?? []) as Pick<
      Prescription,
      "id" | "safety_status"
    >[];
    for (const rx of safetyList) {
      if (rx.safety_status === "CRITICAL_OVERRIDE") {
        criticalOverrideCount += 1;
      } else if (rx.safety_status === "WARNING") {
        warningCount += 1;
      }
    }

    const batches = (batchesRes.data ?? []) as Pick<
      InventoryBatch,
      | "id"
      | "drug_id"
      | "batch_number"
      | "expiry_date"
      | "quantity_remaining"
      | "cost_price"
    >[];

    const flaggedRaw: typeof batches = [];
    for (const batch of batches) {
      if (batch.expiry_date >= todayStr) {
        validInventoryValue +=
          Number(batch.quantity_remaining) * Number(batch.cost_price);
      }

      if (batch.expiry_date < todayStr) {
        expiredCount += 1;
        flaggedRaw.push(batch);
      } else if (batch.expiry_date < in30DaysStr) {
        nearExpiryCount += 1;
        flaggedRaw.push(batch);
      }
    }

    const drugIds = Array.from(new Set(flaggedRaw.map((b) => b.drug_id)));
    const drugMap = new Map<
      string,
      Pick<Drug, "id" | "code" | "brand_name" | "unit">
    >();

    if (drugIds.length > 0) {
      const { data: drugsData } = await db
        .from("drugs")
        .select("id, code, brand_name, unit")
        .in("id", drugIds);

      for (const drug of (drugsData ?? []) as Pick<
        Drug,
        "id" | "code" | "brand_name" | "unit"
      >[]) {
        drugMap.set(drug.id, drug);
      }
    }

    alertBatches = flaggedRaw.map((batch) => {
      const drug = drugMap.get(batch.drug_id);
      return {
        id: batch.id,
        drug_id: batch.drug_id,
        batch_number: batch.batch_number,
        expiry_date: batch.expiry_date,
        quantity_remaining: batch.quantity_remaining,
        drugCode: drug?.code ?? "—",
        drugName: drug?.brand_name ?? "Thuốc trong danh mục",
        unit: drug?.unit ?? "đơn vị",
        daysLeft: diffDaysFromToday(batch.expiry_date, todayStr),
      };
    });

    recentAudits = (auditsRes.data ?? []) as AuditLog[];
  }

  const totalAlertsCount = warningCount + criticalOverrideCount;

  return (
    <div className="space-y-6">
      {seededNow ? (
        <div className="flex items-start gap-3 rounded-xl border border-safe-fg/20 bg-safe-bg px-4 py-3.5 text-sm text-safe-fg">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">
              Đã tự động khởi tạo cơ sở mẫu cho lần đăng nhập đầu tiên!
            </p>
            <p className="mt-0.5 text-xs">
              Hệ thống đã tạo sẵn <strong>{clinic.name}</strong>, 3 hồ sơ bệnh
              nhân mẫu (bao gồm ca dị ứng Amoxicillin và ca tim mạch), các lô
              thuốc FEFO (cận date, hạn dài, đã hết hạn) và nhật ký SHA-256 đầu
              tiên.
            </p>
          </div>
        </div>
      ) : null}

      {dbError ? (
        <div
          role="alert"
          className="rounded-xl border border-critical-fg/25 bg-critical-bg p-4 text-sm text-critical-fg"
        >
          <p className="font-bold">Cần cấp quyền truy cập bảng Supabase</p>
          <p className="mt-1 text-xs leading-5">{dbError}</p>
        </div>
      ) : null}

      {/* 4 Thẻ KPI */}
      <section aria-label="Chỉ số vận hành hôm nay">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="card bg-bg p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Đơn đã xuất hôm nay
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">
                <ClipboardCheck className="h-4 w-4" aria-hidden />
              </div>
            </div>
            <p className="mt-3 font-mono text-3xl font-bold text-ink">
              {dispensedTodayCount}
            </p>
            <p className="mt-1.5 text-xs text-ink-muted">
              Ngày {formatDateVi(todayStr)} · Trạng thái DISPENSED
            </p>
          </div>

          <div className="card bg-bg p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Cảnh báo dược lý đã ghi nhận
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-warning-bg text-warning-fg">
                <ShieldAlert className="h-4 w-4" aria-hidden />
              </div>
            </div>
            <p className="mt-3 font-mono text-3xl font-bold text-ink">
              {totalAlertsCount}
            </p>
            <p className="mt-1.5 text-xs text-ink-muted">
              <span className="font-mono font-semibold text-critical-fg">
                {criticalOverrideCount}
              </span>{" "}
              vượt cảnh báo nặng ·{" "}
              <span className="font-mono font-semibold text-warning-fg">
                {warningCount}
              </span>{" "}
              cảnh báo
            </p>
          </div>

          <div className="card bg-bg p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Lô cận date (&lt;30 ngày)
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-mild-bg text-mild-fg">
                <CalendarClock className="h-4 w-4" aria-hidden />
              </div>
            </div>
            <p className="mt-3 font-mono text-3xl font-bold text-ink">
              {nearExpiryCount}
            </p>
            <p className="mt-1.5 text-xs text-ink-muted">
              Kèm{" "}
              <span className="font-mono font-semibold text-critical-fg">
                {expiredCount}
              </span>{" "}
              lô đã hết hạn bị FEFO chặn
            </p>
          </div>

          <div className="card bg-bg p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Tổng giá trị tồn kho còn hạn
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-safe-bg text-safe-fg">
                <Wallet className="h-4 w-4" aria-hidden />
              </div>
            </div>
            <p className="mt-3 font-mono text-2xl font-bold text-ink sm:text-[26px]">
              {formatVnd(validInventoryValue)}
            </p>
            <p className="mt-1.5 text-xs text-ink-muted">
              Tính theo giá vốn của các lô còn hạn dùng
            </p>
          </div>
        </div>
      </section>

      {/* Bảng cảnh báo Lô–Date & Nhật ký SHA-256 */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Bảng cảnh báo lô cận date & hết hạn */}
        <section className="card overflow-hidden bg-bg lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-bg-subtle px-5 py-4">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 text-warning-fg" aria-hidden />
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Cảnh báo Lô cận date (&lt;30 ngày) &amp; Đã hết hạn
                </h2>
                <p className="text-xs text-ink-muted">
                  Lô đã hết hạn bị khóa tự động khi xuất đơn FEFO
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/inventory"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover"
            >
              Mở kho FEFO
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>

          {alertBatches.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <PackageX className="h-8 w-8 text-safe-fg" aria-hidden />
              <p className="mt-2.5 text-sm font-semibold text-ink">
                Không có lô thuốc cận date hoặc quá hạn
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Tất cả các lô còn tồn kho hiện đều có hạn sử dụng từ 30 ngày trở
                lên.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-bg-subtle/60 text-xs font-semibold text-ink-muted">
                    <th className="px-4 py-3">Thuốc</th>
                    <th className="px-4 py-3">Số lô</th>
                    <th className="px-4 py-3">Hạn dùng</th>
                    <th className="px-4 py-3 text-right">Tồn kho</th>
                    <th className="px-4 py-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {alertBatches.map((batch) => {
                    const isExpired = batch.daysLeft < 0;
                    const isUrgent = batch.daysLeft >= 0 && batch.daysLeft <= 15;

                    return (
                      <tr key={batch.id} className="hover:bg-bg-subtle/60">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-ink">
                            {batch.drugName}
                          </p>
                          <p className="font-mono text-xs text-ink-muted">
                            {batch.drugCode}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">
                          {batch.batch_number}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink">
                          {formatDateVi(batch.expiry_date)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-ink">
                          {batch.quantity_remaining} {batch.unit}
                        </td>
                        <td className="px-4 py-3">
                          {isExpired ? (
                            <span className="badge badge-critical">
                              Hết hạn ({Math.abs(batch.daysLeft)} ngày)
                            </span>
                          ) : isUrgent ? (
                            <span className="badge badge-warning">
                              Cận date ({batch.daysLeft} ngày)
                            </span>
                          ) : (
                            <span className="badge badge-mild">
                              Còn {batch.daysLeft} ngày
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 5 dòng Nhật ký kiểm toán SHA-256 gần nhất */}
        <section className="card overflow-hidden bg-bg lg:col-span-5">
          <div className="flex items-center justify-between gap-3 border-b border-border bg-bg-subtle px-5 py-4">
            <div className="flex items-center gap-2.5">
              <Fingerprint className="h-4 w-4 text-primary" aria-hidden />
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Nhật ký kiểm toán SHA-256
                </h2>
                <p className="text-xs text-ink-muted">
                  5 bản ghi nối chuỗi băm mới nhất
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/settings"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover"
            >
              Kiểm chứng
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>

          {recentAudits.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-ink-muted">
              Chưa có bản ghi nhật ký kiểm toán nào cho cơ sở này.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recentAudits.map((log) => (
                <li key={log.id} className="px-5 py-3.5 hover:bg-bg-subtle/60">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-ink">
                        {translateAuditAction(log.action)}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">
                        Tác nhân: {log.actor_label}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-ink-muted">
                      {formatDateTimeVi(log.created_at)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-border bg-bg-subtle px-2.5 py-1.5 font-mono text-[11px]">
                    <span className="text-ink-muted">HASH:</span>
                    <span className="font-semibold text-primary">
                      {shortenHash(log.record_hash)}
                    </span>
                    <span className="text-ink-muted">· PREV:</span>
                    <span className="text-ink">
                      {shortenHash(log.prev_hash)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default function DashboardOverviewPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Tổng quan Điều hành Lâm sàng &amp; Kho Dược
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Theo dõi đơn thuốc, cảnh báo hoạt chất, lô thuốc cận date FEFO và
            chuỗi băm kiểm toán SHA-256 theo thời gian thực.
          </p>
        </div>

        <Link
          href="/dashboard/prescribe"
          className="btn-primary shrink-0 px-4 py-2.5 text-sm"
        >
          <FilePlus2 className="h-4 w-4" aria-hidden />
          Kê đơn mới
        </Link>
      </div>

      <Suspense fallback={<OverviewSkeleton />}>
        <DashboardOverviewData />
      </Suspense>
    </div>
  );
}
