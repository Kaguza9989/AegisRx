export default function DrugDetailLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Đang tải thông tin chi tiết thuốc"
    >
      <div className="h-9 w-40 animate-pulse rounded-lg bg-accent" />
      <div className="card h-[140px] animate-pulse p-6" />

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card h-[260px] animate-pulse p-5" />
        <div className="card h-[260px] animate-pulse p-5" />
      </div>
    </div>
  );
}
