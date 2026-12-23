export default function PrescribeLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Đang tải màn hình kê đơn"
    >
      <div className="card h-[84px] animate-pulse p-5" />

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="card h-[520px] animate-pulse p-5 lg:col-span-7" />
        <div className="card h-[520px] animate-pulse p-5 lg:col-span-5" />
      </div>

      <div className="card h-[280px] animate-pulse p-5" />
    </div>
  );
}
