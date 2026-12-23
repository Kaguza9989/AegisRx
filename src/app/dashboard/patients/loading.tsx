export default function PatientsLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Đang tải danh sách bệnh nhân"
    >
      <div className="card h-[84px] animate-pulse p-5" />
      <div className="card h-[60px] animate-pulse p-4" />

      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="card h-[190px] animate-pulse p-5" />
        ))}
      </div>
    </div>
  );
}
