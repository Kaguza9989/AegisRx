import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ShieldCheck } from "lucide-react";

import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description:
    "Đăng nhập vào phần mềm kê đơn an toàn và quản lý kho thuốc AegisRx.",
};

function LoginFormSkeleton() {
  return (
    <div className="card w-full max-w-md border-border bg-bg p-8">
      <div className="h-6 w-48 rounded bg-bg-subtle" />
      <div className="mt-6 space-y-4">
        <div className="h-10 w-full rounded-lg bg-bg-subtle" />
        <div className="h-10 w-full rounded-lg bg-bg-subtle" />
        <div className="h-10 w-full rounded-lg bg-accent" />
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-bg-subtle">
      <header className="border-b border-border bg-bg">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-bold text-ink"
          >
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
            <span>AegisRx</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Về trang chủ
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-12">
        <Suspense fallback={<LoginFormSkeleton />}>
          <LoginForm />
        </Suspense>
        <p className="mt-6 max-w-md text-center text-xs text-ink-muted">
          Khi đăng nhập lần đầu, hệ thống tự động tạo sẵn phòng khám mẫu, 3 hồ
          sơ bệnh nhân và các lô thuốc ưu tiên lô sắp hết hạn để bạn dùng thử
          ngay.
        </p>
      </main>
    </div>
  );
}
