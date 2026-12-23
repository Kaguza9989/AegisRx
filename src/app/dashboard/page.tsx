import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  Lock,
  PackagePlus,
  ScanLine,
  ShieldAlert,
  Users,
} from "lucide-react";

import { JudgeQuickGuide } from "@/components/dashboard/judge-quick-guide";
import {
  OverviewBanner,
  OverviewBannerSkeleton,
} from "@/components/dashboard/overview-banner";
import {
  OverviewTrendChart,
  type TrendPoint,
} from "@/components/dashboard/overview-trend-chart";
import {
  PriorityAlertsCard,
  type PriorityAlertItem,
} from "@/components/dashboard/priority-alerts-card";
import {
  RecentPrescriptionsCard,
  toRecentRow,
  type RecentPrescriptionRow,
} from "@/components/dashboard/recent-prescriptions-card";
import { TodayDateLabel } from "@/components/dashboard/today-date-label";
import { getOrBootstrapClinic } from "@/lib/bootstrap-clinic";
import { getClinicLegalProfile } from "@/lib/clinic-legal";
import { fetchClinicCatalogDrugs } from "@/lib/db-server";
import {
  formatDateVi,
  formatNumberVi,
  formatVnd,
} from "@/lib/format-vi";
import { deduplicatePatients } from "@/lib/patient-dedup";
import { extractPrescriptionMeta } from "@/lib/prescription-meta";
import { triggerOpportunisticReminderSweep } from "@/lib/reminders/dispatcher";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasServiceRoleKey } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import {
  PRESCRIPTION_PUBLIC_COLUMNS,
  type Drug,
  type InventoryBatch,
  type Patient,
  type Prescription,
} from "@/lib/types";

const LOW_STOCK_THRESHOLD = 30;

function diffDaysFromToday(expiryDateStr: string, todayStr: string): number {
  const expMs = Date.parse(`${expiryDateStr}T00:00:00Z`);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  return Math.round((expMs - todayMs) / (1000 * 60 * 60 * 24));
}

function toVietnamDateStr(isoStr: string): string {
  const ms = Date.parse(isoStr);
  if (Number.isNaN(ms)) return "";
  return new Date(ms + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function formatDayMonthShort(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải tổng quan">
      <OverviewBannerSkeleton />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="card h-[146px] animate-pulse p-5 lg:col-span-3"
          />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="card h-[360px] animate-pulse p-5 lg:col-span-8" />
        <div className="card h-[360px] animate-pulse p-5 lg:col-span-4" />
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="card h-[340px] animate-pulse p-5 lg:col-span-7" />
        <div className="card h-[340px] animate-pulse p-5 lg:col-span-5" />
      </div>
      <div className="card h-[280px] animate-pulse p-5" />
    </div>
  );
}

async function getWorkingDb() {
  if (!hasServiceRoleKey()) {
    return createClient();
  }
  const admin = createAdminClient();
  const probe = await admin.from("clinics").select("id").limit(1);
  if (!probe.error) {
    return admin;
  }
  return createClient();
}

async function DashboardOverviewData() {
  await connection();

  const boot = await getOrBootstrapClinic();
  if (!boot) {
    redirect("/login");
  }

  const { clinic, seededNow, dbError: bootError } = boot;

  // Mốc thời gian theo múi giờ Việt Nam (+07:00), chỉ chạy sau `await connection()`
  const now = new Date();
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const todayStr = vnNow.toISOString().slice(0, 10);

  const vnIn30Days = new Date(vnNow.getTime());
  vnIn30Days.setUTCDate(vnIn30Days.getUTCDate() + 30);
  const in30DaysStr = vnIn30Days.toISOString().slice(0, 10);

  const last7DateStrings: string[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(vnNow.getTime());
    d.setUTCDate(d.getUTCDate() - offset);
    last7DateStrings.push(d.toISOString().slice(0, 10));
  }

  let dbError = bootError;
  let totalPrescriptions = 0;
  let totalDispensedCount = 0;
  let safeDispensedCount = 0;
  let warnedPrescriptionCount = 0;
  let dispensedTodayCount = 0;
  let todayRevenueVnd = 0;
  let nearExpiryCount = 0;
  let expiredCount = 0;
  let validInventoryValue = 0;
  let lowStockDrugsCount = 0;
  let totalPatientsCount = 0;
  let adherenceTaken7d = 0;
  let adherenceTotal7d = 0;

  const trendByDate = new Map<string, { prescriptions: number; alerts: number }>();
  for (const dStr of last7DateStrings) {
    trendByDate.set(dStr, { prescriptions: 0, alerts: 0 });
  }

  const priorityAlerts: PriorityAlertItem[] = [];
  let recentRows: RecentPrescriptionRow[] = [];
  let isClinicVerified = true;

  if (!dbError) {
    const db = await getWorkingDb();

    const [
      prescriptionsRes,
      patientsRes,
      batchesRes,
      catalogDrugs,
      legalProfile,
      doseLogs7dRes,
    ] = await Promise.all([
      db
        .from("prescriptions")
        .select(PRESCRIPTION_PUBLIC_COLUMNS)
        .eq("clinic_id", clinic.id)
        .order("created_at", { ascending: false })
        .limit(200),
      db
        .from("patients")
        .select(
          "id, clinic_id, full_name, birth_year, weight_kg, phone, allergies, notes, created_at",
        )
        .eq("clinic_id", clinic.id),
      db
        .from("inventory_batches")
        .select(
          "id, drug_id, batch_number, expiry_date, quantity_remaining, cost_price",
        )
        .eq("clinic_id", clinic.id)
        .gt("quantity_remaining", 0)
        .order("expiry_date", { ascending: true }),
      fetchClinicCatalogDrugs(db, clinic.id),
      getClinicLegalProfile(db, clinic.id),
      db
        .from("prescription_dose_logs")
        .select("prescription_id, taken")
        .gte("dose_date", last7DateStrings[0]),
    ]);

    if (prescriptionsRes.error || patientsRes.error || batchesRes.error) {
      dbError =
        prescriptionsRes.error?.message ??
        patientsRes.error?.message ??
        batchesRes.error?.message ??
        "Không thể đọc dữ liệu phòng khám.";
    } else {
      isClinicVerified = legalProfile.verification_status === "VERIFIED";

      const prescriptions = (prescriptionsRes.data ?? []) as Prescription[];
      const rawPatients = (patientsRes.data ?? []) as Patient[];
      const patients = deduplicatePatients(rawPatients);
      const batches = (batchesRes.data ?? []) as Pick<
        InventoryBatch,
        | "id"
        | "drug_id"
        | "batch_number"
        | "expiry_date"
        | "quantity_remaining"
        | "cost_price"
      >[];

      totalPatientsCount = patients.length;
      totalPrescriptions = prescriptions.length;

      const patientNameMap = new Map(rawPatients.map((p) => [p.id, p.full_name]));
      const drugMap = new Map<string, Drug>(catalogDrugs.map((d) => [d.id, d]));

      // Tổng hợp số liệu đơn thuốc & dữ liệu biểu đồ 7 ngày
      for (const rx of prescriptions) {
        const rxDate = toVietnamDateStr(rx.dispensed_at ?? rx.created_at);
        const isAlert =
          rx.safety_status === "WARNING" ||
          rx.safety_status === "CRITICAL_OVERRIDE";

        if (rx.status === "DISPENSED") {
          totalDispensedCount += 1;
          if (rx.safety_status === "SAFE") {
            safeDispensedCount += 1;
          }
          if (rxDate === todayStr) {
            dispensedTodayCount += 1;
            todayRevenueVnd += Number(rx.total_amount ?? 0);
          }
        }

        if (isAlert) {
          warnedPrescriptionCount += 1;
          const patientName = patientNameMap.get(rx.patient_id) ?? "Bệnh nhân";
          priorityAlerts.push({
            id: `rx-${rx.id}`,
            severity:
              rx.safety_status === "CRITICAL_OVERRIDE" ? "CRITICAL" : "WARNING",
            primaryTitle: patientName,
            monoPrefix: "Mã đơn",
            monoCode: rx.code,
            detailText:
              rx.safety_status === "CRITICAL_OVERRIDE"
                ? "Có cảnh báo nguy hiểm — bác sĩ đã xác nhận chuyên môn"
                : "Có lưu ý liều dùng hoặc cần tách giờ uống",
            actionHref: rx.share_token
              ? `/p/${rx.share_token}`
              : "/dashboard/prescribe",
            actionLabel: rx.share_token ? "Mở sổ thuốc" : "Kiểm tra đơn",
            openInNewTab: Boolean(rx.share_token),
          });
        }

        const trendBucket = trendByDate.get(rxDate);
        if (trendBucket) {
          trendBucket.prescriptions += 1;
          if (isAlert) {
            trendBucket.alerts += 1;
          }
        }
      }

      recentRows = prescriptions.slice(0, 6).map((rx) =>
        toRecentRow(
          rx,
          patientNameMap.get(rx.patient_id) ?? "Bệnh nhân",
          extractPrescriptionMeta(rx.safety_report),
        ),
      );

      // Tổng hợp số liệu lô thuốc & thuốc sắp hết tồn
      const validStockByDrug = new Map<string, number>();
      for (const batch of batches) {
        const drug = drugMap.get(batch.drug_id);
        const daysLeft = diffDaysFromToday(batch.expiry_date, todayStr);
        const drugName = drug?.brand_name ?? "Thuốc trong kho";
        const unit = drug?.unit ?? "đơn vị";
        const qty = Number(batch.quantity_remaining);

        if (batch.expiry_date >= todayStr) {
          validInventoryValue += qty * Number(batch.cost_price);
          validStockByDrug.set(
            batch.drug_id,
            (validStockByDrug.get(batch.drug_id) ?? 0) + qty,
          );
        }

        if (batch.expiry_date < todayStr) {
          expiredCount += 1;
          priorityAlerts.push({
            id: `batch-exp-${batch.id}`,
            severity: "BLOCKED",
            primaryTitle: drugName,
            monoPrefix: "Lô",
            monoCode: batch.batch_number,
            detailText: `Hết hạn ${formatDateVi(batch.expiry_date)} · Tồn ${formatNumberVi(qty)} ${unit}`,
            actionHref: "/dashboard/inventory",
            actionLabel: "Kiểm tra kho",
          });
        } else if (batch.expiry_date < in30DaysStr) {
          nearExpiryCount += 1;
          priorityAlerts.push({
            id: `batch-near-${batch.id}`,
            severity: "WARNING",
            primaryTitle: drugName,
            monoPrefix: "Lô",
            monoCode: batch.batch_number,
            detailText: `Còn ${daysLeft} ngày · Tồn ${formatNumberVi(qty)} ${unit}`,
            actionHref: "/dashboard/inventory",
            actionLabel: "Xem lô cận hạn",
          });
        }
      }

      // Đếm thuốc trong danh mục sắp hết tồn kho còn hạn (<= 30 đơn vị)
      for (const drug of catalogDrugs) {
        const validQty = validStockByDrug.get(drug.id) ?? 0;
        if (validQty <= LOW_STOCK_THRESHOLD) {
          lowStockDrugsCount += 1;
        }
      }

      // Tính tỷ lệ tuân thủ uống thuốc 7 ngày của riêng phòng khám hiện tại
      const clinicRxIds = new Set(prescriptions.map((r) => r.id));
      for (const row of (doseLogs7dRes.data ?? []) as Array<{
        prescription_id: string;
        taken: boolean;
      }>) {
        if (!clinicRxIds.has(row.prescription_id)) continue;
        adherenceTotal7d += 1;
        if (row.taken) adherenceTaken7d += 1;
      }
    }
  }

  const adherenceRate7d =
    adherenceTotal7d > 0
      ? Math.round((adherenceTaken7d / adherenceTotal7d) * 100)
      : null;

  const safeRatePercent =
    totalDispensedCount > 0
      ? Math.round((safeDispensedCount / totalDispensedCount) * 100)
      : totalPrescriptions > 0
        ? Math.round((safeDispensedCount / totalPrescriptions) * 100)
        : 100;

  const trendData: TrendPoint[] = last7DateStrings.map((dateStr) => {
    const bucket = trendByDate.get(dateStr) ?? { prescriptions: 0, alerts: 0 };
    return {
      label: formatDayMonthShort(dateStr),
      prescriptions: bucket.prescriptions,
      alerts: bucket.alerts,
    };
  });

  const hasUrgentIssue =
    expiredCount > 0 || nearExpiryCount > 0 || warnedPrescriptionCount > 0;

  triggerOpportunisticReminderSweep();

  return (
    <div className="space-y-6">
      <OverviewBanner
        clinicName={clinic.name}
        isVerified={isClinicVerified}
        hasUrgentIssue={hasUrgentIssue}
      />

      <JudgeQuickGuide />

      {seededNow ? (
        <div className="flex items-start gap-3 rounded-xl border border-[#bbf7d0] bg-safe-bg px-4 py-3.5 text-sm text-safe-fg">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">
              Đã tạo sẵn dữ liệu mẫu cho lần đầu đăng nhập
            </p>
            <p className="mt-0.5 text-xs leading-5">
              Hệ thống đã chuẩn bị sẵn <strong>{clinic.name}</strong>, hồ sơ
              bệnh nhân mẫu (dị ứng thuốc, mang thai, trẻ nhỏ, bệnh mạn tính),
              các lô thuốc mẫu và lịch sử 7 ngày gần nhất để bạn trải nghiệm ngay.
            </p>
          </div>
        </div>
      ) : null}

      {dbError ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-[#fecaca] bg-critical-bg p-4 text-sm text-critical-fg"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div>
            <p className="font-bold">Chưa kết nối được dữ liệu phòng khám</p>
            <p className="mt-1 text-xs leading-5">{dbError}</p>
          </div>
        </div>
      ) : null}

      {/* HÀNG 1: 4 thẻ KPI cùng chiều cao (Grid 12 cột) */}
      <section
        aria-label="Chỉ số kho và an toàn thuốc"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12"
      >
        <div className="card flex h-full flex-col justify-between p-5 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-warning-bg text-warning-fg">
              <CalendarClock className="h-4 w-4" aria-hidden />
            </span>
            <span
              className={`badge ${
                nearExpiryCount > 0 ? "badge-warning" : "badge-safe"
              }`}
            >
              {nearExpiryCount > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{nearExpiryCount > 0 ? "Cần lưu ý" : "Ổn định"}</span>
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline gap-1.5">
              <span className="stat-num text-3xl font-bold text-ink">
                {dbError ? "—" : formatNumberVi(nearExpiryCount)}
              </span>
              <span className="text-xs font-medium text-ink-muted">lô</span>
            </div>
            <p className="mt-1 text-sm font-semibold text-ink">
              Lô sắp hết hạn (30 ngày)
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Tự động ưu tiên xuất trước khi kê đơn
            </p>
          </div>
        </div>

        <div className="card flex h-full flex-col justify-between p-5 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-critical-bg text-critical-fg">
              <Lock className="h-4 w-4" aria-hidden />
            </span>
            <span
              className={`badge ${
                expiredCount > 0 ? "badge-critical" : "badge-safe"
              }`}
            >
              {expiredCount > 0 ? (
                <Lock className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{expiredCount > 0 ? "Đã chặn" : "An toàn"}</span>
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline gap-1.5">
              <span
                className={`stat-num text-3xl font-bold ${
                  expiredCount > 0 ? "text-critical-fg" : "text-ink"
                }`}
              >
                {dbError ? "—" : formatNumberVi(expiredCount)}
              </span>
              <span className="text-xs font-medium text-ink-muted">lô</span>
            </div>
            <p className="mt-1 text-sm font-semibold text-ink">
              Lô hết hạn đã khóa
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Khóa xuất kho tuyệt đối khi quá hạn
            </p>
          </div>
        </div>

        <div className="card flex h-full flex-col justify-between p-5 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-warning-bg text-warning-fg">
              <ShieldAlert className="h-4 w-4" aria-hidden />
            </span>
            <span
              className={`badge ${
                warnedPrescriptionCount > 0 ? "badge-warning" : "badge-safe"
              }`}
            >
              {warnedPrescriptionCount > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>
                {warnedPrescriptionCount > 0 ? "Cần lưu ý" : "An toàn"}
              </span>
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline gap-1.5">
              <span className="stat-num text-3xl font-bold text-ink">
                {dbError ? "—" : formatNumberVi(warnedPrescriptionCount)}
              </span>
              <span className="text-xs font-medium text-ink-muted">đơn</span>
            </div>
            <p className="mt-1 text-sm font-semibold text-ink">
              Đơn bị cảnh báo / chặn
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Đơn an toàn: {formatNumberVi(safeDispensedCount)} ({safeRatePercent}
              %)
            </p>
          </div>
        </div>

        <div className="card flex h-full flex-col justify-between p-5 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-surface-highlight text-primary-accessible">
              <Boxes className="h-4 w-4" aria-hidden />
            </span>
            <span
              className={`badge ${
                lowStockDrugsCount > 0 ? "badge-warning" : "badge-safe"
              }`}
            >
              {lowStockDrugsCount > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{lowStockDrugsCount > 0 ? "Cần lưu ý" : "Đủ tồn"}</span>
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline gap-1.5">
              <span className="stat-num text-3xl font-bold text-ink">
                {dbError ? "—" : formatNumberVi(lowStockDrugsCount)}
              </span>
              <span className="text-xs font-medium text-ink-muted">thuốc</span>
            </div>
            <p className="mt-1 text-sm font-semibold text-ink">
              Thuốc sắp hết tồn kho
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Ngưỡng cảnh báo dưới {LOW_STOCK_THRESHOLD} đơn vị còn hạn
            </p>
          </div>
        </div>
      </section>

      {/* HÀNG 2: Biểu đồ 7 ngày (8 cột) + Việc cần làm nhanh (4 cột) */}
      <div className="grid items-stretch gap-5 lg:grid-cols-12">
        <section
          aria-labelledby="trend-chart-heading"
          className="card flex h-full flex-col justify-between overflow-hidden lg:col-span-8"
        >
          <div className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="trend-chart-heading"
                  className="text-base font-bold text-ink"
                >
                  Số đơn kê &amp; lượt cảnh báo (7 ngày gần nhất)
                </h2>
                <p className="text-xs text-ink-muted">
                  Theo dõi khối lượng kê đơn và số lượt hệ thống cảnh báo an toàn
                  mỗi ngày.
                </p>
              </div>
              <span className="badge border-border bg-bg-subtle text-ink-muted">
                Tổng đã xuất: {formatNumberVi(totalDispensedCount)} đơn
              </span>
            </div>

            <OverviewTrendChart data={trendData} errorMessage={dbError} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-bg-subtle px-5 py-3 text-xs text-ink-muted">
            <span>
              Nguyên tắc xuất kho:{" "}
              <strong className="text-ink">
                ưu tiên lô sắp hết hạn trước
              </strong>{" "}
              và khóa mọi lô đã quá ngày dùng.
            </span>
            <Link
              href="/dashboard/inventory"
              className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-primary-accessible hover:underline"
            >
              <span>Mở Kho thuốc</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        </section>

        <section
          aria-labelledby="quick-actions-heading"
          className="card flex h-full flex-col justify-between overflow-hidden lg:col-span-4"
        >
          <div className="p-5">
            <div className="border-b border-border pb-3">
              <h2
                id="quick-actions-heading"
                className="text-base font-bold text-ink"
              >
                Việc cần làm nhanh
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Lối tắt cho các thao tác thường xuyên tại quầy khám &amp; kho.
              </p>
            </div>

            <nav aria-label="Thao tác nhanh" className="mt-2 divide-y divide-border">
              <Link
                href="/dashboard/prescribe"
                className="group flex min-h-[48px] items-center justify-between gap-2 py-2.5 text-sm font-medium text-ink transition-colors hover:text-primary-accessible"
              >
                <span className="flex items-center gap-2.5">
                  <FilePlus2
                    className="h-4 w-4 shrink-0 text-primary-accessible"
                    aria-hidden
                  />
                  <span>Kê đơn mới &amp; kiểm tra an toàn</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary-accessible"
                  aria-hidden
                />
              </Link>

              <Link
                href="/dashboard/drugs"
                className="group flex min-h-[48px] items-center justify-between gap-2 py-2.5 text-sm font-medium text-ink transition-colors hover:text-primary-accessible"
              >
                <span className="flex items-center gap-2.5">
                  <BookOpen
                    className="h-4 w-4 shrink-0 text-primary-accessible"
                    aria-hidden
                  />
                  <span>Tra cứu thuốc &amp; hoạt chất</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary-accessible"
                  aria-hidden
                />
              </Link>

              <Link
                href="/dashboard/inventory"
                className="group flex min-h-[48px] items-center justify-between gap-2 py-2.5 text-sm font-medium text-ink transition-colors hover:text-primary-accessible"
              >
                <span className="flex items-center gap-2.5">
                  <CalendarClock
                    className="h-4 w-4 shrink-0 text-warning-fg"
                    aria-hidden
                  />
                  <span>Kiểm tra lô sắp hết hạn</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary-accessible"
                  aria-hidden
                />
              </Link>

              <Link
                href="/dashboard/inventory"
                className="group flex min-h-[48px] items-center justify-between gap-2 py-2.5 text-sm font-medium text-ink transition-colors hover:text-primary-accessible"
              >
                <span className="flex items-center gap-2.5">
                  <PackagePlus
                    className="h-4 w-4 shrink-0 text-primary-accessible"
                    aria-hidden
                  />
                  <span>Nhập thêm thuốc sắp hết tồn</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary-accessible"
                  aria-hidden
                />
              </Link>

              <Link
                href="/dashboard/outside-check"
                className="group flex min-h-[48px] items-center justify-between gap-2 py-2.5 text-sm font-medium text-ink transition-colors hover:text-primary-accessible"
              >
                <span className="flex items-center gap-2.5">
                  <ScanLine
                    className="h-4 w-4 shrink-0 text-primary-accessible"
                    aria-hidden
                  />
                  <span>Kiểm tra thuốc mua ngoài</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary-accessible"
                  aria-hidden
                />
              </Link>

              <Link
                href="/dashboard/patients"
                className="group flex min-h-[48px] items-center justify-between gap-2 py-2.5 text-sm font-medium text-ink transition-colors hover:text-primary-accessible"
              >
                <span className="flex items-center gap-2.5">
                  <Users
                    className="h-4 w-4 shrink-0 text-ink-muted"
                    aria-hidden
                  />
                  <span>Quản lý hồ sơ bệnh nhân</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary-accessible"
                  aria-hidden
                />
              </Link>
            </nav>
          </div>

          <div className="border-t border-border-accent bg-surface-highlight px-5 py-3.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-ink">Tỷ lệ đơn an toàn đạt chuẩn</span>
              <span className="stat-num text-primary-accessible">
                {safeRatePercent}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-accent">
              <div
                className="h-full rounded-full bg-primary-accessible"
                style={{ width: `${safeRatePercent}%` }}
              />
            </div>
          </div>
        </section>
      </div>

      {/* HÀNG 3: Cảnh báo cần xử lý ngay (7 cột) + Tóm tắt hoạt động trong ngày (5 cột) */}
      <div className="grid items-stretch gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <PriorityAlertsCard items={priorityAlerts} errorMessage={dbError} />
        </div>

        <section
          aria-labelledby="daily-summary-heading"
          className="card flex h-full flex-col justify-between overflow-hidden lg:col-span-5"
        >
          <div>
            <div className="border-b border-border bg-bg-subtle px-5 py-4">
              <h2
                id="daily-summary-heading"
                className="text-base font-bold text-ink"
              >
                Tóm tắt hoạt động trong ngày
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                <TodayDateLabel prefix="Cập nhật ngày " />
              </p>
            </div>

            {dbError ? (
              <div className="flex flex-col items-center justify-center px-5 py-10 text-center text-critical-fg">
                <AlertCircle className="h-7 w-7" aria-hidden />
                <p className="mt-2 text-sm font-semibold">
                  Chưa có dữ liệu trong ngày
                </p>
                <p className="mt-1 text-xs text-ink-muted">{dbError}</p>
              </div>
            ) : (
              <dl className="divide-y divide-border text-sm">
                <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <dt className="text-ink-muted">Đơn đã xuất hôm nay</dt>
                  <dd className="stat-num font-bold text-ink">
                    {formatNumberVi(dispensedTodayCount)} đơn
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <dt className="text-ink-muted">Tổng tiền thuốc hôm nay</dt>
                  <dd className="stat-num font-mono text-sm font-bold text-primary-accessible">
                    {formatVnd(todayRevenueVnd)}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <dt className="text-ink-muted">Đơn an toàn đã xuất</dt>
                  <dd className="stat-num font-semibold text-safe-fg">
                    {formatNumberVi(safeDispensedCount)} /{" "}
                    {formatNumberVi(
                      Math.max(totalDispensedCount, totalPrescriptions),
                    )}{" "}
                    đơn
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <dt className="text-ink-muted">Giá trị tồn kho còn hạn</dt>
                  <dd className="stat-num font-mono text-sm font-semibold text-ink">
                    {formatVnd(validInventoryValue)}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <dt className="text-ink-muted">Tổng hồ sơ bệnh nhân</dt>
                  <dd className="stat-num font-semibold text-ink">
                    {formatNumberVi(totalPatientsCount)} người
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <dt className="text-ink-muted">Tuân thủ uống thuốc (7 ngày)</dt>
                  <dd
                    className={`stat-num font-bold ${
                      adherenceRate7d === null
                        ? "text-ink-muted"
                        : adherenceRate7d >= 85
                          ? "text-safe-fg"
                          : adherenceRate7d >= 60
                            ? "text-warning-fg"
                            : "text-critical-fg"
                    }`}
                  >
                    {adherenceRate7d === null
                      ? "—"
                      : `${adherenceRate7d}% (${adherenceTaken7d}/${adherenceTotal7d} cữ)`}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <div className="border-t border-border bg-bg-subtle px-5 py-3">
            <Link
              href="/dashboard/settings"
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-primary-accessible hover:underline"
            >
              <ClipboardList className="h-4 w-4 shrink-0" aria-hidden />
              <span>Xem lịch sử đối soát toàn hệ thống</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            </Link>
          </div>
        </section>
      </div>

      {/* HÀNG 4: Bảng đơn thuốc gần đây & trạng thái kiểm duyệt */}
      <RecentPrescriptionsCard rows={recentRows} errorMessage={dbError} />
    </div>
  );
}

export default function DashboardOverviewPage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <DashboardOverviewData />
    </Suspense>
  );
}
