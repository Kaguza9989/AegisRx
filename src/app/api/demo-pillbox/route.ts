import { NextResponse } from "next/server";

import { getDemoPillboxConfig } from "@/lib/demo-config";

export async function GET(request: Request) {
  const config = getDemoPillboxConfig();
  const targetUrl = new URL(config ? config.href : "/", request.url);
  return NextResponse.redirect(targetUrl, {
    status: 307,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
