import type { Metadata } from "next";

import { AuthShell } from "@/components/auth/auth-shell";

import { RegisterForm } from "./register-form";

export const metadata: Metadata = {
  title: "Đăng ký tài khoản",
  description:
    "Tạo tài khoản phòng khám trên AegisRx để bắt đầu kê đơn an toàn và quản lý kho thuốc.",
};

export default function RegisterPage() {
  return (
    <AuthShell
      heading="Khởi tạo cơ sở AegisRx trong chưa đầy 1 phút"
      subheading="Hệ thống chuẩn bị sẵn danh mục hoạt chất, quy tắc kiểm tra tương tác thuốc và dữ liệu mẫu để bác sĩ dùng thử ngay sau khi đăng ký."
    >
      <RegisterForm />
    </AuthShell>
  );
}
