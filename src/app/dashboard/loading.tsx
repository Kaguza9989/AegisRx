import { OverviewBannerSkeleton } from "@/components/dashboard/overview-banner";

export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải tổng quan">
      <OverviewBannerSkeleton />

      {/* Hàng 1: 4 thẻ KPI cùng chiều cao */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="card h-[146px] animate-pulse p-5 lg:col-span-3"
          />
        ))}
      </div>

      {/* Hàng 2: Biểu đồ + Việc cần làm nhanh */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="card h-[360px] animate-pulse p-5 lg:col-span-8" />
        <div className="card h-[360px] animate-pulse p-5 lg:col-span-4" />
      </div>

      {/* Hàng 3: Cảnh báo ưu tiên + Tóm tắt hoạt động */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="card h-[340px] animate-pulse p-5 lg:col-span-7" />
        <div className="card h-[340px] animate-pulse p-5 lg:col-span-5" />
      </div>

      {/* Hàng 4: Đơn thuốc gần đây */}
      <div className="card h-[280px] animate-pulse p-5" />
    </div>
  );
}
