"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AlertCircle, ArrowRight, Loader2, Sparkles } from "lucide-react";

interface DemoLoginButtonProps {
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
}

export function DemoLoginButton({
  fullWidth = false,
  disabled = false,
  className = "",
}: DemoLoginButtonProps) {
  const router = useRouter();
  const inFlightRef = useRef(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDemoLogin() {
    if (inFlightRef.current || isLoading || disabled) {
      return;
    }
    inFlightRef.current = true;
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/demo-login", {
        method: "POST",
        cache: "no-store",
      });

      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      } | null;

      if (!response.ok || !data?.ok) {
        setError(
          data?.error ??
            "Không thể mở chế độ dùng thử lúc này. Vui lòng thử lại.",
        );
        inFlightRef.current = false;
        setIsLoading(false);
        return;
      }

      const target =
        typeof data.redirectTo === "string" &&
        data.redirectTo.startsWith("/dashboard")
          ? data.redirectTo
          : "/dashboard";

      router.push(target);
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ khi mở chế độ dùng thử. Vui lòng thử lại.");
      inFlightRef.current = false;
      setIsLoading(false);
    }
  }

  return (
    <div className={fullWidth ? "w-full" : "inline-flex flex-col items-start"}>
      <button
        type="button"
        onClick={handleDemoLogin}
        disabled={disabled || isLoading}
        aria-busy={isLoading}
        className={`btn-primary min-h-[46px] px-6 text-sm sm:text-base disabled:opacity-60 ${
          fullWidth ? "w-full" : ""
        } ${className}`.trim()}
      >
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
            <span>Đang mở phòng khám mẫu...</span>
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
            <span>Dùng thử ngay (1 chạm)</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
          </>
        )}
      </button>

      {error ? (
        <div
          role="alert"
          className="mt-2 flex items-start gap-2 rounded-lg border border-[#fecaca] bg-critical-bg px-3 py-2 text-xs font-medium text-critical-fg"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      ) : null}
    </div>
  );
}
