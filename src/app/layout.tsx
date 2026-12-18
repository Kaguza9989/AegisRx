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
    default: "AegisRx — Nền tảng Kê đơn An toàn & Quản trị Kho Dược FEFO",
    template: "%s | AegisRx",
  },
  description:
    "AegisRx: kê đơn an toàn xác định 100%, quản trị kho dược theo lô-date FEFO nguyên tử, Sổ Thuốc Số có VietQR, Doctor Pass, chuẩn HL7 FHIR R4 và nhật ký băm SHA-256.",
  applicationName: "AegisRx",
  keywords: [
    "kê đơn an toàn",
    "quản lý kho dược",
    "FEFO",
    "tương tác thuốc",
    "sổ thuốc số",
    "VietQR",
    "HL7 FHIR R4",
  ],
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  ),
  openGraph: {
    title: "AegisRx — Nền tảng Kê đơn An toàn & Quản trị Kho Dược FEFO",
    description:
      "Kê đơn an toàn, kho dược FEFO, Sổ Thuốc Số và chuẩn HL7 FHIR R4 cho phòng khám Việt Nam.",
    locale: "vi_VN",
    type: "website",
    siteName: "AegisRx",
  },
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-bg text-ink font-sans">
        {children}
      </body>
    </html>
  );
}
