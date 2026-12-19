import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  Lock,
  PackagePlus,
  ShieldAlert,
  Users,
} from "lucide-react";

import {
  OverviewBanner,
  OverviewBannerSkeleton,
} from "@/components/dashboard/overview-banner";
import {
  OverviewTrendChart,
  type TrendPoint,
} from "@/components/dashboard/overview-trend-chart";
import {
  RecentPrescriptionsCard,
  toRecentRow,
  type RecentPrescriptionRow,
} from "@/components/dashboard/recent-prescriptions-card";
import { getOrBootstrapClinic } from "@/lib/bootstrap-clinic";
import { getClinicLegalProfile } from "@/lib/clinic-legal";
import { fetchClinicCatalogDrugs } from "@/lib/db-server";
import { deduplicatePatients } from "@/lib/patient-dedup";
import {
  formatDateVi,
  formatNumberVi,
  formatVnd,
} from "@/lib/format-vi";
import { extractPrescriptionMeta } from "@/lib/prescription-meta";
import { createAdminClient } from "@/lib/supabase/admin";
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

const WEEKDAY_LABELS_VI = [
  "Chủ nhật",
  "Thứ hai",
  "Thứ ba",
  "Thứ tư",
  "Thứ năm",
  "Thứ sáu",
  "Thứ bảy",
] as const;

function getWeekdayLabelVi(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  return WEEKDAY_LABELS_VI[d.getUTCDay()];
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5">
      <OverviewBannerSkeleton />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="card h-[440px] p-5 lg:col-span-4" />
        <div className="card h-[440px] p-5 lg:col-span-8" />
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

interface PriorityBatchAlert {
  id: string;
  drugName: string;
  batchNumber: string;
  expiryDate: string;
  quantityRemaining: number;
  unit: string;
  daysLeft: number;
}

interface PriorityPrescriptionAlert {
  id: string;
  code: string;
  patientName: string;
  safetyStatus: Prescription["safety_status"];
  shareToken: string | null;
}

async function DashboardOverviewData() {
  const boot = await getOrBootstrapClinic();
  if (!boot) {
    redirect("/login");
  }

  const { clinic, seededNow, dbError } = boot;

  // Mốc thời gian theo múi giờ Việt Nam (+07:00), chỉ chạy bên trong Suspense
  const now = new Date();
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const todayStr = vnNow.toISOString().slice(0, 10);

  const vnIn30Days = new Date(vnNow.getTime());
  vnIn30Days.setUTCDate(vnIn30Days.getUTCDate() + 30);
  const in30DaysStr = vnIn30Days.toISOString().slice(0, 10);

  // 7 ngày gần nhất cho biểu đồ đường
  const last7DateStrings: string[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(vnNow.getTime());
    d.setUTCDate(d.getUTCDate() - offset);
    last7DateStrings.push(d.toISOString().slice(0, 10));
  }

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

  const trendByDate = new Map<string, { prescriptions: number; alerts: number }>();
  for (const dStr of last7DateStrings) {
    trendByDate.set(dStr, { prescriptions: 0, alerts: 0 });
  }

  let expiredBatches: PriorityBatchAlert[] = [];
  let nearExpiryBatches: PriorityBatchAlert[] = [];
  let flaggedPrescriptions: PriorityPrescriptionAlert[] = [];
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
    ]);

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
      }

      const trendBucket = trendByDate.get(rxDate);
      if (trendBucket) {
        trendBucket.prescriptions += 1;
        if (isAlert) {
          trendBucket.alerts += 1;
        }
      }
    }

    flaggedPrescriptions = prescriptions
      .filter(
        (rx) =>
          rx.safety_status === "WARNING" ||
          rx.safety_status === "CRITICAL_OVERRIDE",
      )
      .slice(0, 4)
      .map((rx) => ({
        id: rx.id,
        code: rx.code,
        patientName: patientNameMap.get(rx.patient_id) ?? "Bệnh nhân",
        safetyStatus: rx.safety_status,
        shareToken: rx.share_token,
      }));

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
      const alertRow: PriorityBatchAlert = {
        id: batch.id,
        drugName: drug?.brand_name ?? "Thuốc trong kho",
        batchNumber: batch.batch_number,
        expiryDate: batch.expiry_date,
        quantityRemaining: Number(batch.quantity_remaining),
        unit: drug?.unit ?? "đơn vị",
        daysLeft,
      };

      if (batch.expiry_date >= todayStr) {
        validInventoryValue +=
          Number(batch.quantity_remaining) * Number(batch.cost_price);
        validStockByDrug.set(
          batch.drug_id,
          (validStockByDrug.get(batch.drug_id) ?? 0) +
            Number(batch.quantity_remaining),
        );
      }

      if (batch.expiry_date < todayStr) {
        expiredCount += 1;
        expiredBatches.push(alertRow);
      } else if (batch.expiry_date < in30DaysStr) {
        nearExpiryCount += 1;
        nearExpiryBatches.push(alertRow);
      }
    }

    // Đếm thuốc trong danh mục sắp hết tồn kho còn hạn (<= 30 đơn vị)
    for (const drug of catalogDrugs) {
      const validQty = validStockByDrug.get(drug.id) ?? 0;
      if (validQty <= LOW_STOCK_THRESHOLD) {
        lowStockDrugsCount += 1;
      }
    }

    expiredBatches = expiredBatches.slice(0, 3);
    nearExpiryBatches = nearExpiryBatches.slice(0, 4);
  }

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

  const totalActionNeeded =
    expiredCount + nearExpiryCount + warnedPrescriptionCount;

  const bannerSummary: string[] = [
    `Hôm nay đã xuất ${formatNumberVi(dispensedTodayCount)} đơn`,
    `${formatNumberVi(nearExpiryCount)} lô sắp hết hạn`,
    `${formatNumberVi(expiredCount)} lô đã khóa`,
    warnedPrescriptionCount > 0
      ? `${formatNumberVi(warnedPrescriptionCount)} đơn đã được hệ thống cảnh báo`
      : "Kiểm tra an toàn thuốc đang hoạt động bình thường",
  ];

  return (
    <div className="space-y-5">
      <OverviewBanner
        clinicName={clinic.name}
        isVerified={isClinicVerified}
        dateLabel={formatDateVi(todayStr)}
        weekdayLabel={getWeekdayLabelVi(todayStr)}
        summaryParts={bannerSummary}
        hasUrgentIssue={expiredCount > 0 || nearExpiryCount > 0}
      />

      {seededNow ? (
        <div className="flex items-start gap-3 rounded-lg border border-[#bbf7d0] bg-safe-bg px-4 py-3 text-sm text-safe-fg">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">
              Đã tạo sẵn dữ liệu mẫu cho lần đầu đăng nhập
            </p>
            <p className="mt-0.5 text-xs">
              Hệ thống đã chuẩn bị sẵn <strong>{clinic.name}</strong>, 4 hồ sơ
              bệnh nhân (có trường hợp dị ứng thuốc, mang thai, trẻ nhỏ và bệnh
              mạn tính), các lô thuốc sắp hết hạn/quá hạn và hoạt động mẫu 7
              ngày gần nhất để bạn trải nghiệm ngay.
            </p>
          </div>
        </div>
      ) : null}

      {dbError ? (
        <div
          role="alert"
          className="rounded-lg border border-[#fecaca] bg-critical-bg p-4 text-sm text-critical-fg"
        >
          <p className="font-bold">Chưa kết nối được dữ liệu phòng khám</p>
          <p className="mt-1 text-xs leading-5">{dbError}</p>
        </div>
      ) : null}

      {/* Bố cục 2 cột phẳng chia ô kẻ mảnh */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* CỘT TRÁI: Cảnh báo cần xử lý ngay + Tóm tắt hoạt động trong ngày */}
        <div className="flex flex-col gap-5 lg:col-span-4">
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-surface-highlight px-4 py-3.5">
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className="h-4 w-4 text-warning-fg"
                  aria-hidden
                />
                <h2 className="text-sm font-bold text-ink">
                  Cảnh báo cần xử lý ngay
                </h2>
              </div>
              <span
                className={`badge ${
                  expiredCount > 0
                    ? "badge-critical"
                    : totalActionNeeded > 0
                      ? "badge-warning"
                      : "badge-safe"
                }`}
              >
                {totalActionNeeded > 0
                  ? `${totalActionNeeded} mục`
                  : "An toàn"}
              </span>
            </div>

            {expiredBatches.length === 0 &&
            nearExpiryBatches.length === 0 &&
            flaggedPrescriptions.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <CheckCircle2
                  className="mx-auto h-7 w-7 text-safe-fg"
                  aria-hidden
                />
                <p className="mt-2 text-sm font-semibold text-ink">
                  Không có cảnh báo gấp
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Tất cả lô thuốc đang còn hạn tốt và chưa có đơn cần lưu ý.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {expiredBatches.map((batch) => (
                  <div key={batch.id} className="bg-bg px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {batch.drugName}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          Lô{" "}
                          <span className="font-mono font-semibold text-ink">
                            {batch.batchNumber}
                          </span>{" "}
                          · Hết hạn {formatDateVi(batch.expiryDate)} · Tồn{" "}
                          {batch.quantityRemaining} {batch.unit}
                        </p>
                      </div>
                      <span className="badge badge-critical shrink-0">
                        <Lock className="h-3 w-3" aria-hidden />
                        Đã chặn
                      </span>
                    </div>
                    <div className="mt-2">
                      <Link
                        href="/dashboard/inventory"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover"
                      >
                        Kiểm tra kho thuốc
                        <ArrowRight className="h-3 w-3" aria-hidden />
                      </Link>
                    </div>
                  </div>
                ))}

                {nearExpiryBatches.map((batch) => (
                  <div key={batch.id} className="bg-bg px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {batch.drugName}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          Lô{" "}
                          <span className="font-mono font-semibold text-ink">
                            {batch.batchNumber}
                          </span>{" "}
                          · Còn {batch.daysLeft} ngày · Tồn{" "}
                          {batch.quantityRemaining} {batch.unit}
                        </p>
                      </div>
                      <span className="badge badge-warning shrink-0">
                        Cần lưu ý
                      </span>
                    </div>
                    <div className="mt-2">
                      <Link
                        href="/dashboard/inventory"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover"
                      >
                        Xem lô sắp hết hạn
                        <ArrowRight className="h-3 w-3" aria-hidden />
                      </Link>
                    </div>
                  </div>
                ))}

                {flaggedPrescriptions.map((rx) => (
                  <div key={rx.id} className="bg-bg px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          Đơn {rx.code} — {rx.patientName}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {rx.safetyStatus === "CRITICAL_OVERRIDE"
                            ? "Đơn có cảnh báo nguy hiểm đã được bác sĩ xác nhận"
                            : "Đơn có lưu ý liều dùng hoặc tách giờ uống"}
                        </p>
                      </div>
                      <span
                        className={`badge shrink-0 ${
                          rx.safetyStatus === "CRITICAL_OVERRIDE"
                            ? "badge-critical"
                            : "badge-warning"
                        }`}
                      >
                        {rx.safetyStatus === "CRITICAL_OVERRIDE"
                          ? "Nguy hiểm"
                          : "Cần lưu ý"}
                      </span>
                    </div>
                    <div className="mt-2">
                      <Link
                        href={
                          rx.shareToken
                            ? `/p/${rx.shareToken}`
                            : "/dashboard/prescribe"
                        }
                        target={rx.shareToken ? "_blank" : undefined}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary-hover"
                      >
                        {rx.shareToken ? "Mở sổ thuốc" : "Kiểm tra đơn"}
                        <ArrowRight className="h-3 w-3" aria-hidden />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Tóm tắt hoạt động trong ngày */}
          <section className="card overflow-hidden">
            <div className="border-b border-border bg-bg-subtle px-4 py-3">
              <h2 className="text-sm font-bold text-ink">
                Tóm tắt hoạt động trong ngày
              </h2>
              <p className="text-xs text-ink-muted">
                Cập nhật ngày {formatDateVi(todayStr)}
              </p>
            </div>
            <dl className="divide-y divide-border text-sm">
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-ink-muted">Đơn đã xuất hôm nay</dt>
                <dd className="stat-num font-bold text-ink">
                  {dispensedTodayCount} đơn
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-ink-muted">Tổng tiền thuốc hôm nay</dt>
                <dd className="stat-num font-mono text-sm font-bold text-primary">
                  {formatVnd(todayRevenueVnd)}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-ink-muted">Giá trị thuốc còn hạn</dt>
                <dd className="stat-num font-mono text-sm font-semibold text-ink">
                  {formatVnd(validInventoryValue)}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-ink-muted">Tổng hồ sơ bệnh nhân</dt>
                <dd className="stat-num font-semibold text-ink">
                  {formatNumberVi(totalPatientsCount)} người
                </dd>
              </div>
            </dl>
            <div className="border-t border-border bg-bg-subtle px-4 py-2.5">
              <Link
                href="/dashboard/settings"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary-hover"
              >
                <ClipboardList className="h-3.5 w-3.5" aria-hidden />
                Xem lịch sử đối soát
                <ArrowRight className="h-3 w-3" aria-hidden />
              </Link>
            </div>
          </section>
        </div>

        {/* CỘT PHẢI: Lưới các ô số liệu vuông vắn liền mạch kẻ mảnh 1px */}
        <div className="lg:col-span-8">
          <div className="glass-panel grid gap-px overflow-hidden bg-border">
            {/* Hàng trên: Ô nổi bật + Biểu đồ đường + Cột Việc cần làm nhanh */}
            <div className="grid gap-px bg-border lg:grid-cols-12">
              {/* Ô nổi bật nền xanh dương rất nhạt #F0F9FF */}
              <div className="flex flex-col justify-between bg-surface-highlight p-6 lg:col-span-4">
                <div>
                  <span className="badge badge-safe">An toàn</span>
                  <p className="mt-3 text-sm font-medium text-ink-muted">
                    Tổng số đơn thuốc an toàn đã xuất
                  </p>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="stat-num text-5xl font-bold text-primary">
                      {formatNumberVi(safeDispensedCount)}
                    </span>
                    <span className="text-sm font-medium text-ink-muted">
                      đơn
                    </span>
                  </div>
                </div>

                <div className="mt-6 border-t border-border-accent pt-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-muted">
                      Tỷ lệ so với tổng đơn
                    </span>
                    <span className="stat-num font-bold text-primary">
                      {safeRatePercent}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-accent">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${safeRatePercent}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-muted">
                    {formatNumberVi(safeDispensedCount)}/
                    {formatNumberVi(Math.max(totalDispensedCount, totalPrescriptions))}{" "}
                    đơn không có cảnh báo
                  </p>
                </div>
              </div>

              {/* Ô biểu đồ đường nét mảnh mượt */}
              <div className="bg-bg p-5 lg:col-span-5">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-ink">
                      Số đơn kê &amp; lượt cảnh báo
                    </h2>
                    <p className="text-xs text-ink-muted">
                      Biểu đồ 7 ngày gần nhất
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-[11px] text-ink-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-3 bg-primary" />
                      Đơn đã kê
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-3 bg-[#F97316]" />
                      Cảnh báo đã chặn
                    </span>
                  </div>
                </div>

                <OverviewTrendChart data={trendData} />
              </div>

              {/* Cột phụ gọn: Việc cần làm nhanh */}
              <div className="flex flex-col bg-bg p-5 lg:col-span-3">
                <h2 className="text-sm font-bold text-ink">
                  Việc cần làm nhanh
                </h2>
                <div className="mt-3 flex flex-1 flex-col divide-y divide-border text-sm">
                  <Link
                    href="/dashboard/prescribe"
                    className="group flex items-center justify-between py-2.5 text-ink hover:text-primary"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <FilePlus2
                        className="h-4 w-4 text-primary"
                        aria-hidden
                      />
                      Kê đơn mới
                    </span>
                    <ArrowRight
                      className="h-3.5 w-3.5 text-ink-muted group-hover:text-primary"
                      aria-hidden
                    />
                  </Link>
                  <Link
                    href="/dashboard/inventory"
                    className="group flex items-center justify-between py-2.5 text-ink hover:text-primary"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <CalendarClock
                        className="h-4 w-4 text-warning-fg"
                        aria-hidden
                      />
                      Kiểm tra lô cận hạn
                    </span>
                    <ArrowRight
                      className="h-3.5 w-3.5 text-ink-muted group-hover:text-primary"
                      aria-hidden
                    />
                  </Link>
                  <Link
                    href="/dashboard/inventory"
                    className="group flex items-center justify-between py-2.5 text-ink hover:text-primary"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <PackagePlus
                        className="h-4 w-4 text-primary"
                        aria-hidden
                      />
                      Nhập thuốc sắp hết
                    </span>
                    <ArrowRight
                      className="h-3.5 w-3.5 text-ink-muted group-hover:text-primary"
                      aria-hidden
                    />
                  </Link>
                  <Link
                    href="/dashboard/patients"
                    className="group flex items-center justify-between py-2.5 text-ink hover:text-primary"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <Users className="h-4 w-4 text-ink-muted" aria-hidden />
                      Hồ sơ bệnh nhân
                    </span>
                    <ArrowRight
                      className="h-3.5 w-3.5 text-ink-muted group-hover:text-primary"
                      aria-hidden
                    />
                  </Link>
                </div>
              </div>
            </div>

            {/* Hàng 4 ô chia cột thẳng hàng (số to + đơn vị nhỏ kế bên) */}
            <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
              <div className="flex flex-col justify-between bg-bg p-5 transition-colors hover:bg-surface-highlight">
                <div className="flex items-center justify-between gap-2">
                  <CalendarClock
                    className="h-4 w-4 text-warning-fg"
                    aria-hidden
                  />
                  <span className="badge badge-warning">Cần lưu ý</span>
                </div>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="stat-num text-3xl font-bold text-ink">
                    {formatNumberVi(nearExpiryCount)}
                  </span>
                  <span className="text-xs font-medium text-ink-muted">lô</span>
                </div>
                <p className="mt-1 text-xs font-medium text-ink-muted">
                  Lô sắp hết hạn (30 ngày)
                </p>
              </div>

              <div className="flex flex-col justify-between bg-bg p-5 transition-colors hover:bg-surface-highlight">
                <div className="flex items-center justify-between gap-2">
                  <Lock className="h-4 w-4 text-critical-fg" aria-hidden />
                  <span className="badge badge-critical">Đã chặn</span>
                </div>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="stat-num text-3xl font-bold text-critical-fg">
                    {formatNumberVi(expiredCount)}
                  </span>
                  <span className="text-xs font-medium text-ink-muted">lô</span>
                </div>
                <p className="mt-1 text-xs font-medium text-ink-muted">
                  Lô hết hạn đã khóa
                </p>
              </div>

              <div className="flex flex-col justify-between bg-bg p-5 transition-colors hover:bg-surface-highlight">
                <div className="flex items-center justify-between gap-2">
                  <ShieldAlert
                    className="h-4 w-4 text-warning-fg"
                    aria-hidden
                  />
                  <span className="badge badge-warning">Cần lưu ý</span>
                </div>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="stat-num text-3xl font-bold text-ink">
                    {formatNumberVi(warnedPrescriptionCount)}
                  </span>
                  <span className="text-xs font-medium text-ink-muted">
                    đơn
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-ink-muted">
                  Đơn bị cảnh báo / chặn
                </p>
              </div>

              <div className="flex flex-col justify-between bg-bg p-5 transition-colors hover:bg-surface-highlight">
                <div className="flex items-center justify-between gap-2">
                  <Boxes className="h-4 w-4 text-primary" aria-hidden />
                  <span
                    className={`badge ${
                      lowStockDrugsCount > 0 ? "badge-warning" : "badge-safe"
                    }`}
                  >
                    {lowStockDrugsCount > 0 ? "Cần lưu ý" : "An toàn"}
                  </span>
                </div>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="stat-num text-3xl font-bold text-ink">
                    {formatNumberVi(lowStockDrugsCount)}
                  </span>
                  <span className="text-xs font-medium text-ink-muted">
                    thuốc
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-ink-muted">
                  Thuốc sắp hết tồn kho
                </p>
              </div>
            </div>

            {/* Thanh ghi chú nguyên tắc dưới cùng của lưới */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-bg-subtle px-5 py-3 text-xs text-ink-muted">
              <span>
                Nguyên tắc xuất kho: Tự động{" "}
                <strong className="text-ink">ưu tiên lô sắp hết hạn</strong> và
                khóa cứng mọi lô đã quá ngày dùng.
              </span>
              <Link
                href="/dashboard/inventory"
                className="inline-flex items-center gap-1 font-semibold text-primary hover:text-primary-hover"
              >
                Mở Kho thuốc
                <ArrowRight className="h-3 w-3" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Bảng đơn thuốc gần đây & trạng thái kiểm duyệt */}
      <RecentPrescriptionsCard rows={recentRows} />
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
