import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  FileCode2,
  KeyRound,
  LockKeyhole,
  PackageCheck,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const PILLARS = [
  {
    number: "01",
    title: "Kiểm duyệt Hoạt chất 100% xác định",
    subtitle: "Deterministic Clinical Safety Engine",
    description:
      "Phân tích tương tác cặp hoạt chất hai chiều, tổng liều tối đa theo mg/ngày và mg/kg, phát hiện trùng hoạt chất và đối chiếu dị ứng bệnh nhân. Bắt buộc ghi nhận lý do vượt cảnh báo nếu có nguy cơ nghiêm trọng.",
    icon: ShieldAlert,
    highlights: [
      "4 mức độ rõ ràng: SAFE / MILD / WARNING / CRITICAL",
      "Không phụ thuộc AI để ra quyết định lâm sàng",
      "Tự động xếp lịch uống cách giờ tương tác",
    ],
  },
  {
    number: "02",
    title: "Xuất kho Nguyên tử FEFO",
    subtitle: "First-Expired, First-Out Atomic RPC",
    description:
      "Quản lý tồn kho theo từng số lô và hạn dùng. Mọi thao tác xuất thuốc đều đi qua Postgres RPC có khóa hàng nguyên tử, ưu tiên xuất lô còn hạn gần nhất và chặn tuyệt đối lô đã quá hạn.",
    icon: PackageCheck,
    highlights: [
      "Không âm kho, chống race condition đồng thời",
      "Truy vết từng viên thuốc tới số lô & hạn dùng",
      "Cảnh báo tự động lô cận date dưới 30 ngày",
    ],
  },
  {
    number: "03",
    title: "Sổ Thuốc Số + Doctor Pass 15 phút",
    subtitle: "Digital Prescription & Ephemeral PIN",
    description:
      "Bệnh nhân xem lịch uống thuốc trực quan, mã thanh toán VietQR theo đơn và in PDF ngay trên điện thoại. Bác sĩ tuyến khác có thể mở hồ sơ an toàn qua mã PIN 4 số tự hủy sau 15 phút.",
    icon: QrCode,
    highlights: [
      "Sổ Thuốc Số công khai bảo mật bằng Share Token",
      "PIN 4 số băm SHA-256 tự động vô hiệu sau 15 phút",
      "In đơn khổ A4/A5 chuẩn phòng khám Việt Nam",
    ],
  },
  {
    number: "04",
    title: "Chuẩn HL7 FHIR R4 & Audit SHA-256",
    subtitle: "Interoperability & Tamper-Evident Ledger",
    description:
      "Xuất đơn thuốc dạng FHIR Bundle (Patient, Organization, Medication, MedicationRequest, DetectedIssue) qua API key agx_live_. Mọi nghiệp vụ đều được băm nối chuỗi SHA-256 chống chỉnh sửa.",
    icon: FileCode2,
    highlights: [
      "Chuỗi băm SHA-256 kiểm chứng toàn vẹn từng bản ghi",
      "Tích hợp liên thông qua API Key băm bảo mật",
      "Trợ lý UX Gemini diễn giải lời dặn (Zod + Fallback)",
    ],
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-accent bg-accent text-primary">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-ink">
                AegisRx
              </span>
              <span className="ml-2 hidden rounded-full border border-border-accent bg-accent px-2 py-0.5 text-[11px] font-semibold text-primary sm:inline-block">
                HealthTech ERP
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-ink-muted md:flex">
            <a href="#bon-tru-cot" className="hover:text-ink">
              4 Trụ cột cốt lõi
            </a>
            <a href="#kiem-chung-lam-sang" className="hover:text-ink">
              Quy trình an toàn
            </a>
            <a href="#bao-mat" className="hover:text-ink">
              Kiến trúc bảo mật
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-lg border border-border bg-bg px-3.5 py-2 text-sm font-semibold text-ink transition-colors hover:bg-bg-subtle"
            >
              Đăng nhập
            </Link>
            <Link href="/register" className="btn-primary px-4 py-2 text-sm">
              Bắt đầu sử dụng
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-border bg-gradient-to-b from-accent/45 via-bg to-bg">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-20">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-border-accent bg-accent px-3.5 py-1 text-xs font-semibold text-primary">
              <Activity className="h-3.5 w-3.5" aria-hidden />
              Nền tảng Kê đơn An toàn &amp; Quản trị Kho Dược FEFO
            </div>

            <h1 className="mt-5 text-3xl font-bold leading-tight tracking-tight text-ink sm:text-4xl lg:text-[42px]">
              Kê đơn chính xác 100%, xuất kho FEFO nguyên tử và liên thông chuẩn{" "}
              <span className="text-primary">HL7 FHIR R4</span>
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-7 text-ink-muted sm:text-lg">
              AegisRx bảo vệ người bệnh trước nguy cơ tương tác thuốc, quá liều
              hoạt chất và thuốc hết hạn — đồng thời tự động hóa sổ thuốc số
              VietQR và nhật ký kiểm toán băm SHA-256 cho phòng khám Việt Nam.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link
                href="/register"
                className="btn-primary px-6 py-3 text-sm sm:text-base"
              >
                Bắt đầu sử dụng miễn phí
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-lg border border-border bg-bg px-6 py-3 text-sm font-semibold text-ink transition-colors hover:bg-bg-subtle sm:text-base"
              >
                Đăng nhập cơ sở
              </Link>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-4 border-t border-border pt-6 sm:grid-cols-3">
              <div>
                <p className="font-mono text-lg font-bold text-ink">100%</p>
                <p className="text-xs text-ink-muted">
                  Logic an toàn xác định
                </p>
              </div>
              <div>
                <p className="font-mono text-lg font-bold text-primary">
                  FEFO RPC
                </p>
                <p className="text-xs text-ink-muted">
                  Khóa lô nguyên tử, 0 âm kho
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="font-mono text-lg font-bold text-ink">SHA-256</p>
                <p className="text-xs text-ink-muted">
                  Chuỗi audit bất biến
                </p>
              </div>
            </div>
          </div>

          {/* Clinical Preview Card */}
          <div className="lg:col-span-5">
            <div className="card overflow-hidden border-border-accent bg-bg shadow-sm">
              <div className="flex items-center justify-between border-b border-border bg-bg-subtle px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
                  <span className="text-xs font-semibold text-ink">
                    Kiểm duyệt lâm sàng &amp; Lô FEFO
                  </span>
                </div>
                <span className="font-mono text-xs font-semibold text-primary">
                  RX-2026-0891
                </span>
              </div>

              <div className="space-y-4 p-5">
                <div className="rounded-lg border border-border bg-bg-subtle p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      Kiểm tra Dị ứng &amp; Tương tác Hoạt chất
                    </span>
                    <span className="badge badge-critical">CRITICAL</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-ink-muted">
                    Bệnh nhân có tiền sử dị ứng{" "}
                    <span className="font-mono font-semibold text-critical-fg">
                      AMOXICILLIN
                    </span>
                    . Hệ thống chặn xuất đơn trừ khi bác sĩ nhập lý do y khoa
                    bắt buộc.
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-bg p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      Lựa chọn Lô xuất kho (FEFO)
                    </span>
                    <span className="badge badge-safe">Hợp lệ</span>
                  </div>
                  <div className="mt-2.5 space-y-1.5 font-mono text-xs">
                    <div className="flex items-center justify-between rounded bg-critical-bg/60 px-2.5 py-1.5 text-critical-fg">
                      <span>LOT-EXP (-5 ngày)</span>
                      <span>Đã khóa · Bỏ qua</span>
                    </div>
                    <div className="flex items-center justify-between rounded bg-accent/60 px-2.5 py-1.5 text-primary">
                      <span>LOT-NEAR (+12 ngày)</span>
                      <span>Ưu tiên xuất #1</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border bg-bg-subtle px-3.5 py-2.5 text-xs">
                  <span className="text-ink-muted">Chuỗi băm Audit</span>
                  <span className="font-mono font-medium text-ink">
                    8f94c2e1…44d9b7a0
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 Pillars Section */}
      <section id="bon-tru-cot" className="bg-bg-subtle py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">
              Kiến trúc 4 Trụ cột
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Giải quyết triệt để rủi ro sai sót kê đơn &amp; thất thoát kho dược
            </h2>
            <p className="mt-3 text-sm leading-6 text-ink-muted sm:text-base">
              Mỗi thành phần trong AegisRx được thiết kế tách biệt trách nhiệm:
              engine lâm sàng xác định 100%, cơ sở dữ liệu nguyên tử và lớp giao
              tiếp thân thiện cho cả bác sĩ lẫn người bệnh.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article
                  key={pillar.number}
                  className="card flex flex-col justify-between bg-bg p-6 transition-colors hover:border-border-accent"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border-accent bg-accent text-primary">
                        <Icon className="h-5 w-5" aria-hidden />
                      </div>
                      <span className="font-mono text-xs font-bold text-primary">
                        TRỤ CỘT {pillar.number}
                      </span>
                    </div>

                    <h3 className="mt-5 text-lg font-bold text-ink">
                      {pillar.title}
                    </h3>
                    <p className="mt-1 font-mono text-xs text-ink-muted">
                      {pillar.subtitle}
                    </p>
                    <p className="mt-3 text-sm leading-6 text-ink-muted">
                      {pillar.description}
                    </p>
                  </div>

                  <ul className="mt-5 space-y-2 border-t border-border pt-4">
                    {pillar.highlights.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-xs font-medium text-ink"
                      >
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-safe-fg"
                          aria-hidden
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Workflow & Security Strip */}
      <section
        id="kiem-chung-lam-sang"
        className="border-t border-border bg-bg py-16"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-3">
            <div id="bao-mat" className="card bg-bg-subtle p-6">
              <div className="flex items-center gap-2.5 text-sm font-bold text-ink">
                <LockKeyhole className="h-4 w-4 text-primary" aria-hidden />
                Bảo mật cấp cơ sở (Multi-tenant RLS)
              </div>
              <p className="mt-2.5 text-sm leading-6 text-ink-muted">
                Cô lập dữ liệu hoàn toàn theo từng cơ sở y tế (`clinic_id`). Khóa
                API và mã PIN Doctor Pass chỉ lưu dạng băm SHA-256, không bao
                giờ gửi về trình duyệt.
              </p>
            </div>

            <div className="card bg-bg-subtle p-6">
              <div className="flex items-center gap-2.5 text-sm font-bold text-ink">
                <KeyRound className="h-4 w-4 text-primary" aria-hidden />
                Khởi tạo mẫu tức thì khi đăng nhập
              </div>
              <p className="mt-2.5 text-sm leading-6 text-ink-muted">
                Tài khoản mới tự động có sẵn 1 cơ sở, 3 bệnh nhân mẫu (có ca dị
                ứng Amoxicillin và ca tim mạch) cùng lô cận date &amp; quá hạn
                để kiểm thử FEFO ngay lập tức.
              </p>
            </div>

            <div className="card bg-bg-subtle p-6">
              <div className="flex items-center gap-2.5 text-sm font-bold text-ink">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden />
                Trợ lý UX Gemini chuẩn Zod + Fallback
              </div>
              <p className="mt-2.5 text-sm leading-6 text-ink-muted">
                AI chỉ hỗ trợ diễn giải lời dặn cho người bệnh bằng ngôn ngữ dễ
                hiểu sau khi kiểm định schema Zod, luôn có phương án dự phòng
                tĩnh nếu quá hạn thời gian.
              </p>
            </div>
          </div>

          {/* CTA Banner */}
          <div className="mt-12 flex flex-col items-start justify-between gap-6 rounded-2xl border border-border-accent bg-accent/55 p-8 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-bold text-ink sm:text-2xl">
                Sẵn sàng vận hành phòng khám an toàn theo chuẩn y khoa số?
              </h2>
              <p className="mt-1.5 text-sm text-ink-muted">
                Đăng nhập hoặc đăng ký tài khoản để trải nghiệm đầy đủ quy trình
                kê đơn, kho FEFO và nhật ký SHA-256.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link
                href="/login"
                className="rounded-lg border border-border bg-bg px-5 py-2.5 text-sm font-semibold text-ink hover:bg-bg-subtle"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="btn-primary px-5 py-2.5 text-sm"
              >
                Bắt đầu sử dụng
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-border bg-bg-subtle py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-2 font-semibold text-ink">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
            <span>AegisRx — Nền tảng Kê đơn An toàn &amp; Kho Dược FEFO</span>
          </div>
          <p>
            Enterprise Medical Light Theme · 100% Tiếng Việt · Chuẩn HL7 FHIR R4
          </p>
        </div>
      </footer>
    </div>
  );
}
