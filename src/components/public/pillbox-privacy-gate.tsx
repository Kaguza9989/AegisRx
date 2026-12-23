"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";

import { MEDICAL_DISCLAIMER_TEXT } from "@/lib/disclaimer";

interface PillboxPrivacyGateProps {
  shareToken: string;
  prescriptionCode: string;
  clinicName: string;
  demoHint?: string | null;
}

export function PillboxPrivacyGate({
  shareToken,
  prescriptionCode,
  clinicName,
  demoHint,
}: PillboxPrivacyGateProps) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 4 || loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/pillbox/${shareToken}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Mã xác nhận chưa đúng.");
      } else {
        router.refresh();
      }
    } catch {
      setError("Lỗi kết nối khi mở sổ thuốc.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="card w-full max-w-md bg-bg p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-border-accent bg-surface-highlight text-primary">
          <Lock className="h-6 w-6" aria-hidden />
        </div>

        <p className="mt-3 text-xs font-semibold text-primary">
          <ShieldCheck className="mr-1 inline h-3.5 w-3.5" aria-hidden />
          Bảo vệ riêng tư sức khỏe
        </p>
        <h1 className="mt-1 text-xl font-bold text-ink">
          Xác nhận mở Sổ thuốc
        </h1>
        <p className="mt-1 text-xs text-ink-muted">
          {clinicName} · Đơn{" "}
          <span className="font-mono font-semibold text-ink">
            {prescriptionCode}
          </span>
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-left">
          <div>
            <label
              htmlFor="pillbox-unlock-code"
              className="block text-sm font-medium text-ink"
            >
              Nhập 4 số cuối điện thoại hoặc năm sinh người bệnh
            </label>
            <input
              id="pillbox-unlock-code"
              type="tel"
              inputMode="numeric"
              maxLength={4}
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, "").slice(0, 4))
              }
              placeholder="••••"
              className="mt-2 w-full rounded-md border border-border bg-bg px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.45em] text-ink focus:border-primary focus:outline-none"
            />
          </div>

          {demoHint ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-accent bg-surface-highlight px-3 py-2 text-xs text-primary-accessible">
              <span>
                Gợi ý mã mở khóa mẫu (4 số):{" "}
                <strong className="font-mono text-sm">{demoHint}</strong>
              </span>
              <button
                type="button"
                onClick={() => setCode(demoHint.replace(/\D/g, "").slice(0, 4))}
                className="rounded border border-border-accent bg-white px-2.5 py-1 text-[11px] font-semibold text-primary-accessible transition-colors hover:bg-accent"
              >
                Điền nhanh
              </button>
            </div>
          ) : null}

          {error ? (
            <div className="rounded-md border border-[#fecaca] bg-critical-bg px-3 py-2.5 text-xs font-semibold text-critical-fg">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={code.length !== 4 || loading}
            className="btn-primary w-full py-3 text-sm disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Đang kiểm tra...
              </>
            ) : (
              "Mở Sổ thuốc"
            )}
          </button>
        </form>

        <div className="mt-5 border-t border-border pt-4">
          <p className="text-xs text-ink-muted">
            Bác sĩ nơi khác cần xem gấp khi cấp cứu?
          </p>
          <Link
            href={`/doctor-pass/${shareToken}`}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden />
            Dùng Mã xem đơn tạm (15 phút)
          </Link>
        </div>
      </div>

      <p className="mt-6 max-w-md text-center text-xs leading-5 text-ink-muted">
        {MEDICAL_DISCLAIMER_TEXT}
      </p>
    </div>
  );
}
