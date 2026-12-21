import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";

import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description:
    "Đăng nhập vào phần mềm kê đơn an toàn và quản lý kho thuốc AegisRx.",
};

function LoginFormSkeleton() {
  return (
    <div
      className="card w-full animate-pulse border-border bg-white p-6 sm:p-8"
      aria-busy="true"
    >
      <div className="h-7 w-48 rounded bg-bg-subtle" />
      <div className="mt-6 space-y-4">
        <div className="h-11 w-full rounded-lg bg-bg-subtle" />
        <div className="h-11 w-full rounded-lg bg-bg-subtle" />
        <div className="h-11 w-full rounded-lg bg-accent" />
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <AuthShell
      heading="Đăng nhập để kiểm duyệt đơn thuốc an toàn mỗi ngày"
      subheading="Đồng bộ tức thì cảnh báo dị ứng, tương tác thuốc, tồn kho lô cận hạn và sổ thuốc cho người bệnh trên cùng một màn hình."
      helperNote="Khi đăng nhập lần đầu, hệ thống tự động tạo sẵn phòng khám mẫu, 4 hồ sơ bệnh nhân và các lô thuốc mẫu để bạn kiểm thử ngay."
    >
      <Suspense fallback={<LoginFormSkeleton />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
