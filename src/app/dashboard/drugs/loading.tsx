export default function DrugsLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Đang tải danh mục tra cứu thuốc"
    >
      <div className="card h-[84px] animate-pulse p-5" />
      <div className="card h-[64px] animate-pulse p-4" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((item) => (
          <div key={item} className="card h-[176px] animate-pulse p-5" />
        ))}
      </div>
    </div>
  );
}
