import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowLeft,
  Boxes,
  Lock,
  ShieldCheck,
  Smartphone,
} from "lucide-react";

const AUTH_BENEFITS = [
  {
    icon: ShieldCheck,
    title: "Kiểm tra dị ứng & thuốc kỵ nhau tức thì",
    description:
      "Cảnh báo ngay hoạt chất gây dị ứng, đơn kê trùng thành phần hoặc quá liều theo tuổi và cân nặng.",
  },
  {
    icon: Boxes,
    title: "Ưu tiên lô sắp hết hạn, khóa thuốc quá ngày dùng",
    description:
      "Tự động xuất lô gần hạn nhất và ngăn chặn xuất kho nhầm thuốc hết hạn hoặc âm tồn kho.",
  },
  {
    icon: Smartphone,
    title: "Sổ thuốc trên điện thoại cho người bệnh & người thân",
    description:
      "Chia rõ cữ uống Sáng–Trưa–Tối, kèm chữ to dễ đọc và mã xem đơn tạm 15 phút khi tái khám.",
  },
] as const;

interface AuthShellProps {
  heading: string;
  subheading: string;
  helperNote?: string;
  children: ReactNode;
}

export function AuthShell({
  heading,
  subheading,
  helperNote,
  children,
}: AuthShellProps) {
  return (
    <div className="flex min-h-screen flex-col text-ink">
      <header className="sticky top-0 z-20 border-b border-border bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center gap-2.5 rounded-lg px-1 font-bold text-ink"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-accessible text-white">
              <ShieldCheck className="h-4 w-4" aria-hidden />
            </span>
            <span className="text-base tracking-tight">AegisRx</span>
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-highlight hover:text-primary-accessible"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
            <span>Về trang chủ</span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center py-8 sm:py-12">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:items-center lg:gap-12">
          {/* Cột trái trên desktop (xuống dưới trên mobile để người dùng thao tác form ngay) */}
          <section
            aria-label="Lợi ích và bảo mật dữ liệu"
            className="order-2 space-y-6 lg:order-1 lg:col-span-6"
          >
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-surface-highlight px-3 py-1 text-xs font-semibold text-primary-accessible">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>Phần mềm phòng khám &amp; nhà thuốc</span>
              </span>
              <h2 className="text-2xl font-bold leading-snug tracking-tight text-ink sm:text-3xl">
                {heading}
              </h2>
              <p className="text-sm leading-6 text-ink-muted sm:text-base">
                {subheading}
              </p>
            </div>

            <ul className="space-y-3.5">
              {AUTH_BENEFITS.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.title}
                    className="card flex items-start gap-3.5 p-4"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-accent bg-surface-highlight text-primary-accessible">
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-ink">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-ink-muted">
                        {item.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="flex items-start gap-3 rounded-xl border border-border-accent bg-surface-highlight p-4 text-xs leading-5 text-ink">
              <Lock
                className="mt-0.5 h-4 w-4 shrink-0 text-primary-accessible"
                aria-hidden
              />
              <div>
                <p className="font-bold text-ink">
                  Cam kết bảo mật dữ liệu y tế
                </p>
                <p className="mt-0.5 text-ink-muted">
                  Hồ sơ bệnh nhân, đơn thuốc và tồn kho được tách biệt độc lập
                  theo từng cơ sở; mọi lịch sử kê đơn và xuất kho đều được ghi
                  vết đối soát chống sửa xóa.
                </p>
              </div>
            </div>
          </section>

          {/* Cột phải trên desktop: Form xác thực */}
          <div className="order-1 flex flex-col items-center lg:order-2 lg:col-span-6 lg:items-end">
            <div className="w-full max-w-md">{children}</div>
            {helperNote ? (
              <p className="mt-4 w-full max-w-md text-center text-xs leading-5 text-ink-muted lg:text-left">
                {helperNote}
              </p>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
