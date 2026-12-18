import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * Supabase client cho Server Components, Server Actions và Route Handlers.
 * Next.js 16: `cookies()` là hàm async nên phải `await`.
 * Luôn tạo client mới cho mỗi request — không dùng chung giữa các request.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Gọi từ Server Component (không được ghi cookie).
            // Có thể bỏ qua nếu proxy đã làm mới phiên đăng nhập.
          }
        },
      },
    },
  );
}
