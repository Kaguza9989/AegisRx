export default function DashboardLoading() {
  return (
    <div className="space-y-5">
      <div className="h-8 w-64 rounded-md bg-border/60" />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="card h-[420px] bg-bg p-5 lg:col-span-4" />
        <div className="card h-[420px] bg-bg p-5 lg:col-span-8" />
      </div>
    </div>
  );
}
