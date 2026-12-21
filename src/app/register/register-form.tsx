"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
  User,
} from "lucide-react";

import { registerAction } from "@/app/actions/auth";
import { registerSchema, zodIssuesToFieldErrors } from "@/lib/validations/auth";

type RegisterField = "fullName" | "email" | "password" | "confirmPassword";

interface PasswordStrength {
  level: 0 | 1 | 2 | 3;
  label: string;
  hint: string;
}

function evaluatePasswordStrength(value: string): PasswordStrength {
  if (!value) {
    return {
      level: 0,
      label: "Chưa nhập mật khẩu",
      hint: "Nên dùng từ 8 ký tự trở lên gồm chữ hoa, chữ thường và chữ số.",
    };
  }

  let score = 0;
  if (value.length >= 6) score += 1;
  if (value.length >= 8) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^a-zA-Z0-9]/.test(value)) score += 1;

  if (value.length < 6 || score <= 2) {
    return {
      level: 1,
      label: "Yếu",
      hint: "Hãy thêm chữ hoa, chữ số hoặc ký tự đặc biệt để tăng bảo mật.",
    };
  }
  if (score <= 3) {
    return {
      level: 2,
      label: "Trung bình",
      hint: "Mật khẩu tạm ổn, dài thêm hoặc thêm số/ký tự sẽ an toàn hơn.",
    };
  }
  return {
    level: 3,
    label: "Mạnh",
    hint: "Mật khẩu có độ an toàn tốt cho tài khoản phòng khám.",
  };
}

export function RegisterForm() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<RegisterField, boolean>>>(
    {},
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const strength = evaluatePasswordStrength(password);

  function validateField(
    field: RegisterField,
    overrides?: Partial<Record<RegisterField, string>>,
  ) {
    const candidate = {
      fullName: overrides?.fullName ?? fullName,
      email: overrides?.email ?? email,
      password: overrides?.password ?? password,
      confirmPassword: overrides?.confirmPassword ?? confirmPassword,
    };

    const parsed = registerSchema.safeParse(candidate);
    if (parsed.success) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        if (field === "password") delete copy.confirmPassword;
        return copy;
      });
      return;
    }

    const map = zodIssuesToFieldErrors(parsed.error.issues);
    setFieldErrors((prev) => {
      const copy = { ...prev };
      if (map[field]) copy[field] = map[field];
      else delete copy[field];

      if (field === "password" && (touched.confirmPassword || candidate.confirmPassword)) {
        if (map.confirmPassword) copy.confirmPassword = map.confirmPassword;
        else delete copy.confirmPassword;
      }
      return copy;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);
    setTouched({
      fullName: true,
      email: true,
      password: true,
      confirmPassword: true,
    });

    const parsed = registerSchema.safeParse({
      fullName,
      email,
      password,
      confirmPassword,
    });
    if (!parsed.success) {
      setFieldErrors(zodIssuesToFieldErrors(parsed.error.issues));
      setFormError("Vui lòng kiểm tra lại các thông tin đăng ký được đánh dấu.");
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
    <div className="card w-full border-border bg-white p-6 sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border-accent bg-accent text-primary-accessible">
          <ShieldCheck className="h-6 w-6" aria-hidden />
        </div>
        <div>
          <h1 className="text-xl font-bold text-ink">Đăng ký cơ sở AegisRx</h1>
          <p className="text-sm text-ink-muted">
            Khởi tạo tài khoản bác sĩ / dược sĩ trưởng
          </p>
        </div>
      </div>

      {successMessage ? (
        <div className="space-y-4 rounded-xl border border-[#bbf7d0] bg-safe-bg p-4 text-sm text-safe-fg">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <p className="font-medium leading-6">{successMessage}</p>
          </div>
          <Link href="/login" className="btn-primary min-h-[44px] w-full text-sm">
            <span>Đi tới trang Đăng nhập</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="register-fullname"
              className="mb-1.5 block text-sm font-semibold text-ink"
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
                aria-invalid={Boolean(fieldErrors.fullName)}
                aria-describedby={
                  fieldErrors.fullName ? "register-fullname-error" : undefined
                }
                onChange={(e) => {
                  const val = e.target.value;
                  setFullName(val);
                  if (touched.fullName || fieldErrors.fullName) {
                    validateField("fullName", { fullName: val });
                  }
                }}
                onBlur={() => {
                  setTouched((prev) => ({ ...prev, fullName: true }));
                  validateField("fullName");
                }}
                placeholder="BS. Nguyễn Minh Anh"
                className="input-field pl-10 pr-3.5"
              />
            </div>
            {fieldErrors.fullName ? (
              <p
                id="register-fullname-error"
                role="alert"
                className="mt-1.5 text-xs font-medium text-critical-fg"
              >
                {fieldErrors.fullName}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="register-email"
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
                id="register-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email ? "register-email-error" : undefined
                }
                onChange={(e) => {
                  const val = e.target.value;
                  setEmail(val);
                  if (touched.email || fieldErrors.email) {
                    validateField("email", { email: val });
                  }
                }}
                onBlur={() => {
                  setTouched((prev) => ({ ...prev, email: true }));
                  validateField("email");
                }}
                placeholder="bacsi@phongkham.vn"
                className="input-field pl-10 pr-3.5"
              />
            </div>
            {fieldErrors.email ? (
              <p
                id="register-email-error"
                role="alert"
                className="mt-1.5 text-xs font-medium text-critical-fg"
              >
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="register-password"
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
                id="register-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={
                  fieldErrors.password
                    ? "register-password-error register-password-strength"
                    : "register-password-strength"
                }
                onChange={(e) => {
                  const val = e.target.value;
                  setPassword(val);
                  if (touched.password || fieldErrors.password) {
                    validateField("password", { password: val });
                  }
                }}
                onBlur={() => {
                  setTouched((prev) => ({ ...prev, password: true }));
                  validateField("password");
                }}
                placeholder="Tối thiểu 6 ký tự"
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

            {/* Chỉ báo độ mạnh mật khẩu (màu + icon + chữ rõ ràng) */}
            <div
              id="register-password-strength"
              aria-live="polite"
              className="mt-2 space-y-1.5"
            >
              <div className="grid grid-cols-3 gap-1.5" aria-hidden>
                <span
                  className={`h-1.5 rounded-full transition-colors ${
                    strength.level === 1
                      ? "bg-critical-fg"
                      : strength.level === 2
                        ? "bg-warning-fg"
                        : strength.level === 3
                          ? "bg-safe-fg"
                          : "bg-border"
                  }`}
                />
                <span
                  className={`h-1.5 rounded-full transition-colors ${
                    strength.level === 2
                      ? "bg-warning-fg"
                      : strength.level === 3
                        ? "bg-safe-fg"
                        : "bg-border"
                  }`}
                />
                <span
                  className={`h-1.5 rounded-full transition-colors ${
                    strength.level === 3 ? "bg-safe-fg" : "bg-border"
                  }`}
                />
              </div>

              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                {strength.level === 1 ? (
                  <ShieldAlert
                    className="h-3.5 w-3.5 shrink-0 text-critical-fg"
                    aria-hidden
                  />
                ) : strength.level === 2 ? (
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0 text-warning-fg"
                    aria-hidden
                  />
                ) : strength.level === 3 ? (
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0 text-safe-fg"
                    aria-hidden
                  />
                ) : null}
                <span>
                  {strength.level > 0 ? (
                    <>
                      Độ mạnh:{" "}
                      <strong
                        className={
                          strength.level === 1
                            ? "text-critical-fg"
                            : strength.level === 2
                              ? "text-warning-fg"
                              : "text-safe-fg"
                        }
                      >
                        {strength.label}
                      </strong>{" "}
                      —{" "}
                    </>
                  ) : null}
                  {strength.hint}
                </span>
              </p>
            </div>

            {fieldErrors.password ? (
              <p
                id="register-password-error"
                role="alert"
                className="mt-1.5 text-xs font-medium text-critical-fg"
              >
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="register-confirm"
              className="mb-1.5 block text-sm font-semibold text-ink"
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
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={
                  fieldErrors.confirmPassword
                    ? "register-confirm-error"
                    : undefined
                }
                onChange={(e) => {
                  const val = e.target.value;
                  setConfirmPassword(val);
                  if (touched.confirmPassword || fieldErrors.confirmPassword) {
                    validateField("confirmPassword", { confirmPassword: val });
                  }
                }}
                onBlur={() => {
                  setTouched((prev) => ({ ...prev, confirmPassword: true }));
                  validateField("confirmPassword");
                }}
                placeholder="Nhập lại mật khẩu"
                className="input-field pl-10 pr-12"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={
                  showConfirm ? "Ẩn xác nhận mật khẩu" : "Hiện xác nhận mật khẩu"
                }
                aria-pressed={showConfirm}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-highlight hover:text-primary-accessible"
              >
                {showConfirm ? (
                  <EyeOff className="h-4 w-4" aria-hidden />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden />
                )}
              </button>
            </div>
            {fieldErrors.confirmPassword ? (
              <p
                id="register-confirm-error"
                role="alert"
                className="mt-1.5 text-xs font-medium text-critical-fg"
              >
                {fieldErrors.confirmPassword}
              </p>
            ) : null}
          </div>

          {/* Lỗi máy chủ hiển thị rõ phía trên nút */}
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
                <span>Đang tạo tài khoản...</span>
              </>
            ) : (
              <>
                <span>Đăng ký &amp; Khởi tạo Cơ sở</span>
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
          className="inline-flex min-h-[40px] items-center rounded-lg px-2 py-1 font-semibold text-primary-accessible transition-colors hover:bg-surface-highlight hover:underline"
        >
          Đăng nhập ngay
        </Link>
      </div>
    </div>
  );
}
