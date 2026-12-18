"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";

import { registerAction } from "@/app/actions/auth";
import { registerSchema, zodIssuesToFieldErrors } from "@/lib/validations/auth";

export function RegisterForm() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const parsed = registerSchema.safeParse({
      fullName,
      email,
      password,
      confirmPassword,
    });
    if (!parsed.success) {
      setFieldErrors(zodIssuesToFieldErrors(parsed.error.issues));
      setFormError("Vui lòng kiểm tra lại các thông tin đăng ký bên dưới.");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const result = await registerAction(parsed.data);
      if (!result.ok) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        setFormError(result.error ?? "Không thể đăng ký tài khoản.");
        return;
      }

      if (result.requiresEmailConfirmation) {
        setSuccessMessage(
          result.message ??
            "Đăng ký thành công! Vui lòng xác nhận email trước khi đăng nhập.",
        );
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setFormError("Đã xảy ra lỗi kết nối. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="card w-full max-w-md border-border bg-bg p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border-accent bg-accent text-primary">
          <ShieldCheck className="h-6 w-6" aria-hidden />
        </div>
        <div>
          <h1 className="text-xl font-bold text-ink">Đăng ký cơ sở AegisRx</h1>
          <p className="text-sm text-ink-muted">
            Khởi tạo tài khoản bác sĩ / dược sĩ trưởng
          </p>
        </div>
      </div>

      {formError ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-lg border border-critical-fg/20 bg-critical-bg px-3.5 py-3 text-sm text-critical-fg"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{formError}</span>
        </div>
      ) : null}

      {successMessage ? (
        <div className="space-y-4 rounded-xl border border-safe-fg/20 bg-safe-bg p-4 text-sm text-safe-fg">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <p className="font-medium leading-6">{successMessage}</p>
          </div>
          <Link href="/login" className="btn-primary w-full py-2.5 text-sm">
            Đi tới trang Đăng nhập
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="register-fullname"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Họ và tên Bác sĩ / Dược sĩ
            </label>
            <div className="relative">
              <User
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden
              />
              <input
                id="register-fullname"
                name="fullName"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="BS. Nguyễn Minh Anh"
                className="w-full rounded-lg border border-border bg-bg py-2.5 pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
              />
            </div>
            {fieldErrors.fullName ? (
              <p className="mt-1 text-xs font-medium text-critical-fg">
                {fieldErrors.fullName}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Email công việc
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden
              />
              <input
                id="register-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="bacsi@phongkham.vn"
                className="w-full rounded-lg border border-border bg-bg py-2.5 pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
              />
            </div>
            {fieldErrors.email ? (
              <p className="mt-1 text-xs font-medium text-critical-fg">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Mật khẩu
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden
              />
              <input
                id="register-password"
                name="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                className="w-full rounded-lg border border-border bg-bg py-2.5 pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
              />
            </div>
            {fieldErrors.password ? (
              <p className="mt-1 text-xs font-medium text-critical-fg">
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="register-confirm"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Xác nhận mật khẩu
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden
              />
              <input
                id="register-confirm"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu"
                className="w-full rounded-lg border border-border bg-bg py-2.5 pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-primary focus:outline-none"
              />
            </div>
            {fieldErrors.confirmPassword ? (
              <p className="mt-1 text-xs font-medium text-critical-fg">
                {fieldErrors.confirmPassword}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-primary w-full py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              "Đang tạo tài khoản..."
            ) : (
              <>
                Đăng ký &amp; Khởi tạo Cơ sở
                <ArrowRight className="h-4 w-4" aria-hidden />
              </>
            )}
          </button>
        </form>
      )}

      <div className="mt-6 border-t border-border pt-5 text-center text-sm text-ink-muted">
        Đã có tài khoản?{" "}
        <Link
          href="/login"
          className="font-semibold text-primary hover:text-primary-hover"
        >
          Đăng nhập ngay
        </Link>
      </div>
    </div>
  );
}
