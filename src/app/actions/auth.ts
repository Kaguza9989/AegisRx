"use server";

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import {
  loginSchema,
  registerSchema,
  translateAuthErrorVi,
  zodIssuesToFieldErrors,
} from "@/lib/validations/auth";

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  requiresEmailConfirmation?: boolean;
  message?: string;
}

export async function loginAction(payload: {
  email: string;
  password: string;
}): Promise<AuthActionResult> {
  const parsed = loginSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Vui lòng kiểm tra lại thông tin đăng nhập.",
      fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    return {
      ok: false,
      error: translateAuthErrorVi(error.message),
    };
  }

  return { ok: true };
}

export async function registerAction(payload: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<AuthActionResult> {
  const parsed = registerSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Thông tin đăng ký chưa hợp lệ. Vui lòng kiểm tra lại.",
      fieldErrors: zodIssuesToFieldErrors(parsed.error.issues),
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
      },
    },
  });

  if (error) {
    return {
      ok: false,
      error: translateAuthErrorVi(error.message),
    };
  }

  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    return {
      ok: false,
      error: "Email này đã được đăng ký. Vui lòng chuyển sang trang Đăng nhập.",
    };
  }

  if (data.session) {
    return {
      ok: true,
      requiresEmailConfirmation: false,
    };
  }

  return {
    ok: true,
    requiresEmailConfirmation: true,
    message:
      "Đăng ký tài khoản thành công! Vui lòng kiểm tra hộp thư email để kích hoạt tài khoản trước khi đăng nhập.",
  };
}

export async function logoutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
