import { NextResponse } from "next/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await context.params;
  const safeToken = encodeURIComponent(shareToken.trim());

  const manifest = {
    name: "Sổ thuốc AegisRx",
    short_name: "Sổ thuốc",
    description: "Lịch uống thuốc hằng ngày và nhắc giờ uống thuốc trực tiếp từ AegisRx.",
    start_url: `/p/${safeToken}`,
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#FFFFFF",
    theme_color: "#0284C7",
    lang: "vi",
    icons: [
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable",
      },
    ],
  };

  return NextResponse.json(manifest, {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
