export default function SettingsLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Đang tải cài đặt phòng khám"
    >
      <div className="card h-[84px] animate-pulse p-5" />

      <div className="space-y-5">
        <div className="card h-[240px] animate-pulse p-5" />
        <div className="card h-[240px] animate-pulse p-5" />
        <div className="card h-[200px] animate-pulse p-5" />
      </div>
    </div>
  );
}
