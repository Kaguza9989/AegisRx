import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "AegisRx - Quản lý đơn thuốc an toàn",
    template: "%s | AegisRx",
  },
  description:
    "Phần mềm hỗ trợ kê đơn an toàn & quản lý kho cho phòng khám/nhà thuốc nhỏ, kèm sổ thuốc cho người bệnh.",
  applicationName: "AegisRx - Quản lý đơn thuốc an toàn",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "AegisRx",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  keywords: [
    "kê đơn an toàn",
    "quản lý kho thuốc",
    "ưu tiên lô sắp hết hạn",
    "kiểm tra dị ứng thuốc",
    "sổ thuốc điện tử",
  ],
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000"),
  ),
  openGraph: {
    title: "AegisRx - Quản lý đơn thuốc an toàn",
    description:
      "Phần mềm hỗ trợ kê đơn an toàn & quản lý kho cho phòng khám/nhà thuốc nhỏ, kèm sổ thuốc cho người bệnh.",
    locale: "vi_VN",
    type: "website",
    siteName: "AegisRx",
  },
};

export const viewport: Viewport = {
  themeColor: "#0284C7",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col text-ink font-sans"
      >
        {children}
      </body>
    </html>
  );
}
