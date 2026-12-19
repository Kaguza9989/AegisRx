"use client";

import { Sparkles, X } from "lucide-react";

export interface AiDraftBannerItem {
  drugId: string;
  brandName: string;
  cachDung: string;
  lyDo: string;
}

interface AiDraftBannerProps {
  tomTatChoBacSi: string;
  items: AiDraftBannerItem[];
  onDismiss: () => void;
}

export function AiDraftBanner({
  tomTatChoBacSi,
  items,
  onDismiss,
}: AiDraftBannerProps) {
  return (
    <div className="mt-4 rounded-lg border border-border-accent bg-surface-highlight/85 p-4 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-primary">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
          <p className="text-sm font-bold text-ink">
            Gợi ý đơn nháp tham khảo
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded p-1 text-ink-muted hover:bg-white hover:text-ink"
          aria-label="Ẩn ghi chú gợi ý"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      {tomTatChoBacSi ? (
        <p className="mt-2 leading-5 text-ink">{tomTatChoBacSi}</p>
      ) : null}

      {items.length > 0 ? (
        <ul className="mt-2.5 space-y-1.5 border-t border-border-accent/80 pt-2.5">
          {items.map((item) => (
            <li key={item.drugId} className="leading-5 text-ink-muted">
              <strong className="text-ink">{item.brandName}:</strong>{" "}
              {item.lyDo}{" "}
              <span className="font-medium text-primary">
                ({item.cachDung})
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <p className="mt-3 rounded-md border border-border-accent bg-white/90 px-3 py-2 text-[11px] font-medium leading-4 text-ink">
        Đây là đơn nháp gợi ý theo chẩn đoán và tồn kho hiện có. Bác sĩ vui
        lòng kiểm tra lại liều lượng và chịu trách nhiệm chuyên môn trước khi
        xuất đơn.
      </p>
    </div>
  );
}
