import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from "lucide-react";

import { DemoLoginButton } from "@/components/auth/demo-login-button";
import { FaqSection } from "@/components/landing/faq-section";
import { LandingHeader } from "@/components/landing/landing-header";
import { ProductShowcase } from "@/components/landing/product-showcase";
import { getDemoPillboxConfig } from "@/lib/demo-config";
import { MEDICAL_DISCLAIMER_TEXT } from "@/lib/disclaimer";

async function DemoPillboxEntry() {
  await connection();
  const demoPillbox = getDemoPillboxConfig();
  if (!demoPillbox) {
    return null;
  }

  return (
    <Link
      href={demoPillbox.href}
      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border-accent bg-surface-highlight px-4 py-2 text-sm font-semibold text-primary-accessible transition-colors hover:bg-accent"
    >
      <Smartphone className="h-4 w-4 shrink-0" aria-hidden />
      <span>Xem thử Sổ thuốc người bệnh</span>
    </Link>
  );
}

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Chọn bệnh nhân & kê đơn",
    description:
      "Mở hồ sơ bệnh nhân kèm cân nặng, dị ứng và tình trạng đặc biệt rồi chọn thuốc cùng liều dùng hàng ngày.",
    icon: UserCheck,
  },
  {
    step: "02",
    title: "Kiểm tra dị ứng & trùng thuốc",
    description:
      "Rà soát ngay hoạt chất dị ứng, thuốc kỵ nhau, cộng dồn liều giữa nhiều biệt dược và cảnh báo quá ngưỡng.",
    icon: ShieldAlert,
  },
  {
    step: "03",
    title: "Xuất lô sắp hết hạn trước",
    description:
      "Ưu tiên lấy lô thuốc còn hạn gần nhất, khóa chặt lô đã hết hạn để tránh xuất nhầm và không âm kho.",
    icon: Boxes,
  },
  {
    step: "04",
    title: "Gửi sổ thuốc cho người bệnh",
    description:
      "Gửi đường dẫn mở trên điện thoại với lịch Sáng–Trưa–Tối dễ đọc, chữ to và mã xem đơn tạm 15 phút.",
    icon: Smartphone,
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col text-ink">
      <LandingHeader />

      {/* Khối mở đầu (Hero) */}
      <section className="border-b border-border py-10 sm:py-14 lg:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
            {/* Cột trái: Tiêu đề gọn 2-3 dòng + lợi ích cụ thể + 1 CTA chính & 1 CTA outline */}
            <div className="space-y-5 lg:col-span-7">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-surface-highlight px-3 py-1 text-xs font-semibold text-primary-accessible">
                <ClipboardCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>Dành cho phòng khám &amp; nhà thuốc nhỏ</span>
              </span>

              <h1 className="text-3xl font-bold leading-[1.22] tracking-tight [word-spacing:normal] text-ink sm:text-4xl lg:text-[2.5rem]">
                <span>Kê đơn an toàn &amp; quản lý kho thuốc</span>{" "}
                <span className="text-primary-accessible">
                  gọn nhẹ cho phòng khám
                </span>
              </h1>

              <p className="max-w-xl text-base leading-7 text-ink-muted">
                Chặn kịp thời đơn trùng hoạt chất hoặc dị ứng thuốc, tự động ưu
                tiên xuất lô sắp hết hạn trước và gửi sổ thuốc nhắc giờ uống về
                điện thoại người bệnh.
              </p>

              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-start gap-3">
                  <DemoLoginButton />

                  <Link
                    href="/login"
                    className="btn-outline min-h-[46px] px-5 text-sm sm:text-base"
                  >
                    <span>Đăng nhập phòng khám</span>
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Suspense fallback={null}>
                    <DemoPillboxEntry />
                  </Suspense>

                  <Link
                    href="/register"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary-accessible transition-colors hover:bg-surface-highlight hover:underline"
                  >
                    <span>Tạo tài khoản miễn phí</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                  </Link>
                </div>
              </div>
            </div>

            {/* Cột phải: Mockup gọn bảng kiểm tra tình huống thực tế (căn hàng chuẩn) */}
            <div className="lg:col-span-5">
              <div className="card overflow-hidden border-border-strong bg-white">
                <div className="border-b border-border bg-surface-highlight px-5 py-3.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-primary-accessible">
                    Tình huống kiểm tra thực tế
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-ink">
                    Kiểm duyệt tự động trước khi xuất thuốc
                  </p>
                </div>

                <ul className="divide-y divide-border">
                  <li className="px-5 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-bold text-ink">
                        Dị ứng &amp; quá liều hoạt chất
                      </span>
                      <span className="badge badge-critical shrink-0">
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
                        <span>Đã chặn</span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      Phát hiện bệnh nhân dị ứng Amoxicillin — khóa nút xuất đơn
                      cho tới khi đổi thuốc hoặc nhập lý do chuyên môn.
                    </p>
                  </li>

                  <li className="px-5 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-bold text-ink">
                        Thuốc kỵ nhau khi uống chung
                      </span>
                      <span className="badge badge-warning shrink-0">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                        <span>Cần lưu ý</span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      Tự động tách khung giờ uống cách nhau ít nhất 4 tiếng vào
                      lịch Sáng – Trưa – Tối cho người bệnh.
                    </p>
                  </li>

                  <li className="px-5 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-bold text-ink">
                        Ưu tiên lô sắp hết hạn
                      </span>
                      <span className="badge badge-safe shrink-0">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                        <span>An toàn</span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      Tự bỏ qua lô quá hạn sử dụng và trừ kho từ lô còn hạn gần
                      nhất.
                    </p>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quy trình 4 bước có số bước rõ ràng & đường/mũi tên nối */}
      <section
        id="quy-trinh"
        className="scroll-mt-20 border-b border-border bg-white/55 py-14 sm:py-16"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-primary-accessible">
              Quy trình 4 bước rõ ràng
            </p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Gọn nhẹ từ lúc kê đơn đến khi người bệnh uống đúng giờ
            </h2>
          </div>

          <div className="relative mt-9">
            {/* Đường nối ngang trên desktop giữa 4 bước */}
            <div
              className="pointer-events-none absolute left-[12%] right-[12%] top-7 hidden h-0.5 bg-border-accent lg:block"
              aria-hidden
            />

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STEPS.map((item, idx) => {
                const Icon = item.icon;
                const isLast = idx === WORKFLOW_STEPS.length - 1;
                return (
                  <article
                    key={item.step}
                    className="card relative flex flex-col justify-between p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-h-[28px] items-center gap-1.5 rounded-full bg-primary-accessible px-3 py-1 font-mono text-xs font-bold text-white">
                          Bước {item.step}
                        </span>
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-border-accent bg-surface-highlight text-primary-accessible">
                          <Icon className="h-5 w-5" aria-hidden />
                        </span>
                      </div>

                      <h3 className="mt-4 text-base font-bold text-ink">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-6 text-ink-muted">
                        {item.description}
                      </p>
                    </div>

                    {!isLast ? (
                      <div
                        className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-primary-accessible lg:justify-end"
                        aria-hidden
                      >
                        <span>Tiếp theo</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </div>
                    ) : (
                      <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-safe-fg">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                        <span>Hoàn tất quy trình</span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Khối xem trước sản phẩm tương tác */}
      <section
        id="man-hinh-san-pham"
        className="scroll-mt-20 border-b border-border py-14 sm:py-16"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-7 max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-primary-accessible">
              Xem trước sản phẩm
            </p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Giao diện rõ ràng cho bác sĩ tại quầy và người bệnh ở nhà
            </h2>
          </div>

          <ProductShowcase />
        </div>
      </section>

      {/* Lợi ích thực tế */}
      <section
        id="loi-ich"
        className="scroll-mt-20 border-b border-border bg-white/55 py-14 sm:py-16"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-5 md:grid-cols-3">
            <div className="card p-6">
              <p className="text-xs font-bold uppercase tracking-wide text-primary-accessible">
                Rõ ràng &amp; dễ đọc
              </p>
              <h3 className="mt-2 text-lg font-bold text-ink">
                100% tiếng Việt đời thường
              </h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Không dùng thuật ngữ khó hiểu. Bác sĩ, dược sĩ và người bệnh lớn
                tuổi đều nhìn nhanh biết ngay thuốc nào an toàn, thuốc nào cần
                lưu ý.
              </p>
            </div>

            <div className="card p-6">
              <p className="text-xs font-bold uppercase tracking-wide text-primary-accessible">
                Lưu gọn trên điện thoại
              </p>
              <h3 className="mt-2 text-lg font-bold text-ink">
                Dùng như ứng dụng thật
              </h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Mở trên trình duyệt điện thoại rồi chọn &ldquo;Thêm vào màn hình
                chính&rdquo; để truy cập nhanh toàn màn hình bất cứ lúc nào.
              </p>
            </div>

            <div className="card border-border-accent bg-surface-highlight p-6">
              <p className="text-xs font-bold uppercase tracking-wide text-primary-accessible">
                Có sẵn dữ liệu mẫu
              </p>
              <h3 className="mt-2 text-lg font-bold text-ink">
                Dùng thử ngay sau khi đăng ký
              </h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Tự động tạo sẵn hồ sơ bệnh nhân mẫu (có ca dị ứng thuốc, thai
                kỳ, trẻ nhỏ) và các lô thuốc sắp hết hạn, quá hạn để trải nghiệm
                ngay.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Hỏi đáp ngắn (FAQ) */}
      <section id="hoi-dap" className="scroll-mt-20 py-14 sm:py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="mb-7 text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-primary-accessible">
              Câu hỏi thường gặp
            </p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Giải đáp nhanh trước khi bắt đầu
            </h2>
          </div>

          <FaqSection />

          <div className="mt-10 flex flex-col items-start justify-between gap-5 rounded-2xl border border-border-accent bg-surface-highlight p-6 sm:flex-row sm:items-center sm:p-7">
            <div>
              <h3 className="text-xl font-bold text-ink">
                Bắt đầu sử dụng AegisRx cho phòng khám của bạn
              </h3>
              <p className="mt-1 text-sm text-ink-muted">
                Đăng nhập để xem bảng tổng quan cảnh báo, kho thuốc và kê đơn an
                toàn ngay hôm nay.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-start gap-2.5">
              <DemoLoginButton />
              <Link href="/login" className="btn-outline min-h-[46px] text-sm">
                Đăng nhập
              </Link>
              <Link href="/register" className="btn-outline min-h-[46px] text-sm">
                <span>Tạo tài khoản</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="mt-auto border-t border-border bg-white py-8">
        <div className="mx-auto max-w-6xl space-y-4 px-4 text-xs text-ink-muted sm:px-6">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 font-bold text-ink">
              <ShieldCheck
                className="h-4 w-4 text-primary-accessible"
                aria-hidden
              />
              <span>AegisRx — Phần mềm kê đơn an toàn &amp; kho thuốc</span>
            </div>
            <nav aria-label="Liên kết chân trang" className="flex flex-wrap gap-4">
              <a href="#quy-trinh" className="hover:text-primary-accessible">
                Quy trình
              </a>
              <a
                href="#man-hinh-san-pham"
                className="hover:text-primary-accessible"
              >
                Sản phẩm
              </a>
              <a href="#hoi-dap" className="hover:text-primary-accessible">
                Hỏi đáp
              </a>
              <Link href="/login" className="hover:text-primary-accessible">
                Đăng nhập
              </Link>
              <Link href="/register" className="hover:text-primary-accessible">
                Đăng ký
              </Link>
            </nav>
          </div>
          <p className="border-t border-border pt-3 text-center leading-5 sm:text-left">
            {MEDICAL_DISCLAIMER_TEXT}
          </p>
        </div>
      </footer>
    </div>
  );
}
