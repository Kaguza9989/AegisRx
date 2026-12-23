export default function OutsideCheckLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Đang tải kiểm tra thuốc mua ngoài"
    >
      <div className="card h-[84px] animate-pulse p-5" />

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="card h-[360px] animate-pulse p-5 lg:col-span-5" />
        <div className="card h-[360px] animate-pulse p-5 lg:col-span-7" />
      </div>
    </div>
  );
}
