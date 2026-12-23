export default function InventoryLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Đang tải quản lý kho thuốc"
    >
      <div className="card h-[84px] animate-pulse p-5" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="card h-[120px] animate-pulse p-5" />
        ))}
      </div>

      <div className="card h-[64px] animate-pulse p-4" />
      <div className="card h-[420px] animate-pulse p-5" />
    </div>
  );
}
