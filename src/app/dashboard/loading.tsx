export default function DashboardLoading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-72 rounded-lg bg-border/60" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="card h-28 bg-bg p-5">
            <div className="h-3.5 w-32 rounded bg-bg-subtle" />
            <div className="mt-4 h-7 w-24 rounded bg-bg-subtle" />
          </div>
        ))}
      </div>
      <div className="card h-64 bg-bg p-6" />
    </div>
  );
}
