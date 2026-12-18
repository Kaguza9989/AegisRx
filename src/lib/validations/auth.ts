import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập địa chỉ email")
    .pipe(z.email({ error: "Địa chỉ email không hợp lệ" })),
  password: z
    .string()
    .min(6, "Mật khẩu phải có ít nhất 6 ký tự")
    .max(128, "Mật khẩu tối đa 128 ký tự"),
});

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Vui lòng nhập họ và tên (tối thiểu 2 ký tự)")
      .max(100, "Họ và tên tối đa 100 ký tự"),
    email: z
      .string()
      .trim()
      .min(1, "Vui lòng nhập địa chỉ email")
      .pipe(z.email({ error: "Địa chỉ email không hợp lệ" })),
    password: z
      .string()
      .min(6, "Mật khẩu phải có ít nhất 6 ký tự")
      .max(128, "Mật khẩu tối đa 128 ký tự"),
    confirmPassword: z.string().min(1, "Vui lòng xác nhận lại mật khẩu"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Mật khẩu xác nhận không khớp",
    path: ["confirmPassword"],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;

export function zodIssuesToFieldErrors(
  issues: z.core.$ZodIssue[],
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

export function translateAuthErrorVi(rawMessage: string): string {
  const msg = rawMessage.toLowerCase();

  if (msg.includes("invalid login credentials")) {
    return "Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.";
  }
  if (msg.includes("email not confirmed")) {
    return "Email chưa được xác nhận. Vui lòng kiểm tra hộp thư để kích hoạt tài khoản.";
  }
  if (msg.includes("user already registered") || msg.includes("already been registered")) {
    return "Email này đã được đăng ký. Vui lòng chuyển sang trang Đăng nhập.";
  }
  if (msg.includes("rate limit") || msg.includes("too many requests")) {
    return "Bạn đã thao tác quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.";
  }
  if (msg.includes("password should be at least")) {
    return "Mật khẩu chưa đạt độ dài tối thiểu (ít nhất 6 ký tự).";
  }
  if (msg.includes("invalid email") || msg.includes("unable to validate email")) {
    return "Định dạng địa chỉ email không hợp lệ.";
  }
  if (msg.includes("signup is disabled")) {
    return "Chức năng đăng ký hiện đang tạm khóa trên hệ thống.";
  }

  return "Không thể xác thực tài khoản lúc này. Vui lòng thử lại sau.";
}
