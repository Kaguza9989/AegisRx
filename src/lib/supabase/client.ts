import { createBrowserClient } from "@supabase/ssr";

/**
 * Supabase client cho Client Components (trình duyệt).
 * Chỉ dùng anon key công khai; mọi quyền truy cập do RLS kiểm soát.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
