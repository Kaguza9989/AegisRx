"use client";

import { useSyncExternalStore } from "react";

const WEEKDAYS_VI = [
  "Chủ nhật",
  "Thứ hai",
  "Thứ ba",
  "Thứ tư",
  "Thứ năm",
  "Thứ sáu",
  "Thứ bảy",
] as const;

function formatVietnamToday(includeWeekday: boolean): string {
  const now = new Date();
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const day = String(vnTime.getUTCDate()).padStart(2, "0");
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, "0");
  const year = vnTime.getUTCFullYear();
  const dateStr = `${day}/${month}/${year}`;
  const weekday = WEEKDAYS_VI[vnTime.getUTCDay()];
  return includeWeekday ? `${weekday}, ${dateStr}` : dateStr;
}

const emptySubscribe = () => () => {};

interface TodayDateLabelProps {
  prefix?: string;
  includeWeekday?: boolean;
  className?: string;
}

export function TodayDateLabel({
  prefix = "",
  includeWeekday = false,
  className = "",
}: TodayDateLabelProps) {
  const label = useSyncExternalStore(
    emptySubscribe,
    () => formatVietnamToday(includeWeekday),
    () => "",
  );

  if (!label) {
    return (
      <span className={className} aria-hidden>
        {prefix}hôm nay
      </span>
    );
  }

  return (
    <span className={className}>
      {prefix}
      {label}
    </span>
  );
}
