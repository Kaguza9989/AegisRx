export interface SupabaseConfigStatus {
  configured: boolean;
  reason?: string;
}

const PLACEHOLDER_URL_MARKERS = [
  "your-project-ref",
  "your-project-id",
  "example.supabase.co",
];

const PLACEHOLDER_KEY_MARKERS = [
  "your-anon-key",
  "your_anon_key",
  "your-key-here",
];

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

  if (!url || !anonKey) {
    return {
      configured: false,
      reason:
        "Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY trong .env.local.",
    };
  }

  const lowerUrl = url.toLowerCase();
  if (
    !lowerUrl.startsWith("http://") &&
    !lowerUrl.startsWith("https://")
  ) {
    return {
      configured: false,
      reason:
        "NEXT_PUBLIC_SUPABASE_URL trong .env.local không đúng định dạng URL (cần bắt đầu bằng https://).",
    };
  }

  if (PLACEHOLDER_URL_MARKERS.some((marker) => lowerUrl.includes(marker))) {
    return {
      configured: false,
      reason:
        "NEXT_PUBLIC_SUPABASE_URL đang là giá trị mẫu (your-project-ref.supabase.co). Hãy thay bằng Project URL thật từ Supabase Dashboard.",
    };
  }

  const lowerKey = anonKey.toLowerCase();
  if (PLACEHOLDER_KEY_MARKERS.some((marker) => lowerKey.includes(marker))) {
    return {
      configured: false,
      reason:
        "NEXT_PUBLIC_SUPABASE_ANON_KEY đang là giá trị mẫu (your-anon-key-here). Hãy thay bằng Anon Key thật từ Supabase Dashboard.",
    };
  }

  return { configured: true };
}

export function hasServiceRoleKey(): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!key) return false;
  const lower = key.toLowerCase();
  if (lower.includes("your-service-role") || lower.includes("your_service_role")) {
    return false;
  }
  return true;
}
