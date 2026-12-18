import { ShieldCheck } from "lucide-react";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center bg-bg-subtle px-6 py-24">
      <section className="card w-full max-w-2xl p-10">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-border-accent bg-accent px-3 py-1 text-sm font-medium text-primary">
          <ShieldCheck className="h-4 w-4" aria-hidden />
          HealthTech ERP
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-ink">
          AegisRx — Nền tảng Kê đơn An toàn &amp; Quản trị Kho Dược FEFO
        </h1>
        <p className="mt-4 text-base leading-7 text-ink-muted">
          Kê đơn an toàn xác định 100%, kho lô-date FEFO nguyên tử, Sổ Thuốc Số
          có VietQR, Doctor Pass, chuẩn HL7 FHIR R4 và nhật ký băm SHA-256.
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          <span className="badge badge-safe">An toàn</span>
          <span className="badge badge-mild">Lưu ý nhẹ</span>
          <span className="badge badge-warning">Cảnh báo</span>
          <span className="badge badge-critical">Nguy hiểm</span>
        </div>
        <p className="mt-8 font-mono text-xs text-ink-muted">
          Phiên bản khởi tạo · Ngày 1 · Bước 1
        </p>
      </section>
    </main>
  );
}
