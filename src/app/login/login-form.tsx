"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";

import { loginAction } from "@/app/actions/auth";
import { DemoLoginButton } from "@/components/auth/demo-login-button";
import { loginSchema, zodIssuesToFieldErrors } from "@/lib/validations/auth";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const safeNext =
    rawNext && rawNext.startsWith("/dashboard") ? rawNext : "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean }>(
    {},
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function validateSingleField(field: "email" | "password", nextVal: string) {
    const candidate = {
      email: field === "email" ? nextVal : email,
      password: field === "password" ? nextVal : password,
    };
    const parsed = loginSchema.safeParse(candidate);
    if (parsed.success) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
      return;
    }
    const map = zodIssuesToFieldErrors(parsed.error.issues);
    setFieldErrors((prev) => {
      const copy = { ...prev };
      if (map[field]) {
        copy[field] = map[field];
      } else {
        delete copy[field];
      }
      return copy;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setTouched({ email: true, password: true });

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setFieldErrors(zodIssuesToFieldErrors(parsed.error.issues));
      setFormError("Vui lòng kiểm tra lại thông tin ở các ô được đánh dấu.");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const result = await loginAction(parsed.data);
      if (!result.ok) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        setFormError(result.error ?? "Đăng nhập không thành công.");
        return;
      }

      router.push(safeNext);
      router.refresh();
    } catch {
      setFormError("Đã xảy ra lỗi kết nối. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="card w-full border-border bg-white p-6 sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border-accent bg-accent text-primary-accessible">
          <ShieldCheck className="h-6 w-6" aria-hidden />
        </div>
        <div>
          <h1 className="text-xl font-bold text-ink">Đăng nhập AegisRx</h1>
          <p className="text-sm text-ink-muted">
            Truy cập trạm kê đơn và kho thuốc của cơ sở
          </p>
        </div>
      </div>

      <div className="mb-5 rounded-xl border border-border-accent bg-surface-highlight p-4">
        <p className="mb-2.5 text-xs font-semibold text-primary-accessible">
          Dành cho Ban Giám Khảo &amp; khách trải nghiệm nhanh:
        </p>
        <DemoLoginButton fullWidth disabled={isSubmitting} />
      </div>

      <div className="relative mb-5 flex items-center">
        <div className="flex-1 border-t border-border" />
        <span className="px-3 text-xs font-medium text-ink-muted">
          hoặc đăng nhập tài khoản cơ sở
        </span>
        <div className="flex-1 border-t border-border" />
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="login-email"
            className="mb-1.5 block text-sm font-semibold text-ink"
          >
            Email công việc
          </label>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden
            />
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={
                fieldErrors.email ? "login-email-error" : undefined
              }
              onChange={(e) => {
                const val = e.target.value;
                setEmail(val);
                if (touched.email || fieldErrors.email) {
                  validateSingleField("email", val);
                }
              }}
              onBlur={() => {
                setTouched((prev) => ({ ...prev, email: true }));
                validateSingleField("email", email);
              }}
              placeholder="bacsi@phongkham.vn"
              className="input-field pl-10 pr-3.5"
            />
          </div>
          {fieldErrors.email ? (
            <p
              id="login-email-error"
              role="alert"
              className="mt-1.5 text-xs font-medium text-critical-fg"
            >
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="mb-1.5 block text-sm font-semibold text-ink"
          >
            Mật khẩu
          </label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden
            />
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password ? "login-password-error" : undefined
              }
              onChange={(e) => {
                const val = e.target.value;
                setPassword(val);
                if (touched.password || fieldErrors.password) {
                  validateSingleField("password", val);
                }
              }}
              onBlur={() => {
                setTouched((prev) => ({ ...prev, password: true }));
                validateSingleField("password", password);
              }}
              placeholder="Nhập mật khẩu (tối thiểu 6 ký tự)"
              className="input-field pl-10 pr-12"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              aria-pressed={showPassword}
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-highlight hover:text-primary-accessible"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden />
              ) : (
                <Eye className="h-4 w-4" aria-hidden />
              )}
            </button>
          </div>
          {fieldErrors.password ? (
            <p
              id="login-password-error"
              role="alert"
              className="mt-1.5 text-xs font-medium text-critical-fg"
            >
              {fieldErrors.password}
            </p>
          ) : null}
        </div>

        {/* Lỗi máy chủ đặt rõ ngay phía trên nút Đăng nhập */}
        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-[#fecaca] bg-critical-bg px-3.5 py-3 text-sm text-critical-fg"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{formError}</span>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting}
          className="btn-primary min-h-[44px] w-full text-sm"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              <span>Đang xác thực...</span>
            </>
          ) : (
            <>
              <span>Đăng nhập vào hệ thống</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 border-t border-border pt-5 text-center text-sm text-ink-muted">
        Chưa có tài khoản cơ sở?{" "}
        <Link
          href="/register"
          className="inline-flex min-h-[40px] items-center rounded-lg px-2 py-1 font-semibold text-primary-accessible transition-colors hover:bg-surface-highlight hover:underline"
        >
          Đăng ký tài khoản mới
        </Link>
      </div>
    </div>
  );
}
