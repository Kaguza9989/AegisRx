import { OverviewBannerSkeleton } from "@/components/dashboard/overview-banner";

export default function DashboardLoading() {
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
