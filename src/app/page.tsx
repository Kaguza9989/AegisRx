import Link from "next/link";
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from "lucide-react";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Chọn bệnh nhân & kê đơn",
    description:
      "Mở hồ sơ sẵn có của người bệnh (tuổi, cân nặng, dị ứng) rồi thêm từng thuốc và liều dùng hàng ngày.",
    icon: UserCheck,
  },
  {
    step: "02",
    title: "Tự động kiểm tra dị ứng & trùng thuốc",
    description:
      "Rà soát ngay hoạt chất dị ứng, thuốc kỵ nhau, cộng dồn liều trùng giữa nhiều loại thuốc và cảnh báo vượt ngưỡng.",
    icon: ShieldAlert,
  },
  {
    step: "03",
    title: "Tự xuất lô sắp hết hạn trước",
    description:
      "Ưu tiên lấy lô thuốc còn hạn gần nhất, khóa chặt lô đã hết hạn để tránh xuất nhầm và không bao giờ âm kho.",
    icon: Boxes,
  },
  {
    step: "04",
    title: "Gửi sổ thuốc về điện thoại người bệnh",
    description:
      "Bệnh nhân mở đường dẫn trên điện thoại để xem giờ uống, mã thanh toán ngân hàng và mã xem đơn tạm 15 phút khi tái khám.",
    icon: Smartphone,
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      {/* Thanh đầu trang phẳng kẻ mảnh */}
      <header className="sticky top-0 z-30 border-b border-border bg-bg">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-border-accent bg-surface-highlight text-primary">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </div>
            <div className="leading-tight">
              <span className="text-base font-bold tracking-tight text-ink">
                AegisRx
              </span>
              <span className="ml-2 hidden text-xs font-medium text-ink-muted sm:inline">
                Quản lý đơn thuốc an toàn
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-ink-muted md:flex">
            <a href="#quy-trinh" className="hover:text-ink">
              Quy trình 4 bước
            </a>
            <a href="#loi-ich" className="hover:text-ink">
              Lợi ích thực tế
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="rounded-md border border-border bg-bg px-3.5 py-2 text-sm font-semibold text-ink transition-colors hover:bg-bg-subtle"
            >
              Đăng nhập
            </Link>
            <Link href="/register" className="btn-primary px-4 py-2 text-sm">
              Bắt đầu dùng
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      {/* Khối mở đầu chia ô lưới phẳng */}
      <section className="border-b border-border bg-bg">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
          <div className="overflow-hidden rounded-lg border border-border bg-border grid gap-px lg:grid-cols-12">
            {/* Ô nội dung chính */}
            <div className="bg-bg p-8 sm:p-10 lg:col-span-7">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-surface-highlight px-3 py-1 text-xs font-semibold text-primary">
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden />
                Dành cho phòng khám &amp; nhà thuốc nhỏ
              </span>

              <h1 className="mt-5 text-3xl font-bold leading-tight tracking-tight text-ink sm:text-4xl">
                Phần mềm hỗ trợ kê đơn an toàn &amp; quản lý kho cho phòng
                khám/nhà thuốc nhỏ, kèm sổ thuốc cho người bệnh
              </h1>

              <p className="mt-4 max-w-xl text-base leading-7 text-ink-muted">
                Hạn chế nhầm lẫn dị ứng, tránh kê trùng thành phần thuốc, ưu
                tiên xuất lô sắp hết hạn trước và giúp người bệnh uống thuốc
                đúng giờ ngay trên điện thoại.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/register"
                  className="btn-primary px-6 py-3 text-sm sm:text-base"
                >
                  Tạo tài khoản miễn phí
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-md border border-border bg-bg px-6 py-3 text-sm font-semibold text-ink transition-colors hover:bg-bg-subtle sm:text-base"
                >
                  Đăng nhập phòng khám
                </Link>
              </div>
            </div>

            {/* Ô minh họa trực quan bằng lưới ô mảnh */}
            <div className="flex flex-col bg-bg-subtle lg:col-span-5">
              <div className="border-b border-border bg-surface-highlight px-6 py-4">
                <p className="text-xs font-semibold text-primary">
                  Tình huống kiểm tra thực tế
                </p>
                <p className="mt-1 text-sm font-bold text-ink">
                  Tránh nhầm thuốc trước khi giao cho người bệnh
                </p>
              </div>

              <div className="grid flex-1 grid-cols-1 gap-px bg-border">
                <div className="flex items-start justify-between gap-3 bg-bg px-6 py-4">
                  <div>
                    <p className="text-xs font-medium text-ink-muted">
                      Cảnh báo dị ứng &amp; quá liều
                    </p>
                    <p className="mt-1 text-sm font-semibold text-ink">
                      Bệnh nhân dị ứng Amoxicillin
                    </p>
                  </div>
                  <span className="badge badge-critical">Đã chặn</span>
                </div>

                <div className="flex items-start justify-between gap-3 bg-bg px-6 py-4">
                  <div>
                    <p className="text-xs font-medium text-ink-muted">
                      Kiểm tra thuốc kỵ nhau
                    </p>
                    <p className="mt-1 text-sm font-semibold text-ink">
                      Tự xếp giờ uống cách nhau 4 tiếng
                    </p>
                  </div>
                  <span className="badge badge-warning">Cần lưu ý</span>
                </div>

                <div className="flex items-start justify-between gap-3 bg-bg px-6 py-4">
                  <div>
                    <p className="text-xs font-medium text-ink-muted">
                      Ưu tiên lô sắp hết hạn
                    </p>
                    <p className="mt-1 text-sm font-semibold text-ink">
                      Tự bỏ qua lô quá hạn, xuất lô còn hạn gần nhất
                    </p>
                  </div>
                  <span className="badge badge-safe">An toàn</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 bước quy trình nối tiếp */}
      <section id="quy-trinh" className="border-b border-border bg-bg-subtle py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Quy trình 4 bước rõ ràng
            </p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Gọn nhẹ từ lúc kê đơn đến khi gửi sổ thuốc cho người bệnh
            </h2>
          </div>

          <div className="mt-8 overflow-hidden rounded-lg border border-border bg-border grid gap-px sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.step}
                  className="flex flex-col justify-between bg-bg p-6"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-border-accent bg-surface-highlight text-primary">
                        <Icon className="h-5 w-5" aria-hidden />
                      </div>
                      <span className="stat-num font-mono text-2xl font-bold text-primary/35">
                        {item.step}
                      </span>
                    </div>

                    <h3 className="mt-5 text-base font-bold text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-ink-muted">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center gap-1.5 border-t border-border pt-3 text-xs font-medium text-ink-muted">
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-safe-fg"
                      aria-hidden
                    />
                    <span>Bước {Number(item.step)}/4</span>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Lợi ích thực tế chia 3 ô phẳng */}
      <section id="loi-ich" className="bg-bg py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="overflow-hidden rounded-lg border border-border bg-border grid gap-px md:grid-cols-3">
            <div className="bg-bg p-6">
              <p className="text-xs font-semibold text-primary">
                Rõ ràng &amp; dễ đọc
              </p>
              <h3 className="mt-2 text-base font-bold text-ink">
                100% tiếng Việt đời thường
              </h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Không dùng thuật ngữ khó hiểu. Bác sĩ, dược sĩ và người bệnh
                đều nhìn nhanh biết ngay thuốc nào an toàn, thuốc nào cần lưu ý.
              </p>
            </div>

            <div className="bg-bg p-6">
              <p className="text-xs font-semibold text-primary">
                Lưu gọn trên điện thoại
              </p>
              <h3 className="mt-2 text-base font-bold text-ink">
                Dùng như ứng dụng thật
              </h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Mở trên trình duyệt điện thoại rồi chọn &ldquo;Thêm vào màn hình
                chính&rdquo; để truy cập nhanh toàn màn hình bất cứ lúc nào.
              </p>
            </div>

            <div className="bg-surface-highlight p-6">
              <p className="text-xs font-semibold text-primary">
                Có sẵn dữ liệu mẫu
              </p>
              <h3 className="mt-2 text-base font-bold text-ink">
                Dùng thử ngay sau khi đăng ký
              </h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                Tự động tạo sẵn hồ sơ bệnh nhân mẫu (có ca dị ứng thuốc) và các
                lô thuốc sắp hết hạn, quá hạn để bạn trải nghiệm ngay.
              </p>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-5 rounded-lg border border-border-accent bg-surface-highlight p-7 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-bold text-ink">
                Bắt đầu sử dụng AegisRx cho phòng khám của bạn
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                Đăng nhập để xem bảng tổng quan cảnh báo, kho thuốc và kê đơn
                an toàn ngay hôm nay.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2.5">
              <Link
                href="/login"
                className="rounded-md border border-border bg-bg px-5 py-2.5 text-sm font-semibold text-ink hover:bg-bg-subtle"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="btn-primary px-5 py-2.5 text-sm"
              >
                Tạo tài khoản
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="mt-auto border-t border-border bg-bg-subtle py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-2 font-semibold text-ink">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
            <span>AegisRx - Quản lý đơn thuốc an toàn</span>
          </div>
          <p>Hỗ trợ kê đơn an toàn &amp; quản lý kho cho phòng khám, nhà thuốc nhỏ</p>
        </div>
      </footer>
    </div>
  );
}
