"use client";

import Link from "next/link";
import { KeyRound, Printer, Share2, Check } from "lucide-react";
import { useState } from "react";

export function DigitalPillboxActions({
  shareToken,
}: {
  shareToken: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  };

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => window.print()}
        className="btn-primary text-sm"
      >
        <Printer className="h-4 w-4" aria-hidden />
        In đơn thuốc (A4 / A5 PDF)
      </button>

      <button
        type="button"
        onClick={handleCopyLink}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-3.5 py-2 text-sm font-semibold text-ink hover:bg-bg-subtle"
      >
        {copied ? (
          <>
            <Check className="h-4 w-4 text-safe-fg" aria-hidden />
            Đã sao chép liên kết
          </>
        ) : (
          <>
            <Share2 className="h-4 w-4" aria-hidden />
            Sao chép liên kết
          </>
        )}
      </button>

      <Link
        href={`/doctor-pass/${shareToken}`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border-accent bg-accent/60 px-3.5 py-2 text-sm font-semibold text-primary hover:bg-accent"
      >
        <KeyRound className="h-4 w-4" aria-hidden />
        Mã xem đơn tạm (15 phút)
      </Link>
    </div>
  );
}