import { NextResponse } from "next/server";

import { getDemoLoginCredentials } from "@/lib/demo-config";
import { createClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

export async function POST() {
  const creds = getDemoLoginCredentials();
  if (!creds) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Chế độ dùng thử chưa được cấu hình trên máy chủ. Vui lòng đăng nhập bằng tài khoản phòng khám.",
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: creds.email,
      password: creds.password,
    });

    if (error) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Không thể khởi tạo phiên dùng thử lúc này. Vui lòng thử lại sau ít phút.",
        },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { ok: true, redirectTo: "/dashboard" },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Không thể khởi tạo phiên dùng thử lúc này. Vui lòng thử lại sau ít phút.",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
