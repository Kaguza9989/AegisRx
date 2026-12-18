import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

import { RegisterForm } from "./register-form";

export const metadata: Metadata = {
  title: "Đăng ký tài khoản",
  description:
    "Tạo tài khoản cơ sở y tế trên AegisRx để tự động khởi tạo kho dược FEFO và kê đơn an toàn.",
};

export default function RegisterPage() {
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
        <RegisterForm />
      </main>
    </div>
  );
}
