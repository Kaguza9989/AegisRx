"use client";

import { HeartPulse } from "lucide-react";

import {
  addDaysIso,
  getCheckinKey,
  type DoseCheckinRecord,
  type DosePeriod,
} from "@/lib/prescription-meta";

interface AdherenceMeterProps {
  /** Các buổi trong ngày thực sự có thuốc (Sáng / Trưa / Tối). */
  activePeriods: DosePeriod[];
  checkins: Record<string, DoseCheckinRecord>;
  todayStr: string;
  /** Ngày bắt đầu dùng đơn (YYYY-MM-DD, giờ Việt Nam). */
  startDateStr: string;
  /** Số ngày dùng thuốc dài nhất trong đơn. */
  daysSupply: number;
  /** Giờ hiện tại theo giờ Việt Nam (0–23), do máy chủ truyền vào để tránh lệch hiển thị. */
  currentHour: number;
  largeText?: boolean;
}

/** Giờ bắt đầu mỗi buổi: chỉ tính “cữ cần uống” khi buổi đó đã đến (hoặc đã bấm uống). */
const PERIOD_START_HOUR: Record<DosePeriod, number> = {
  MORNING: 6,
  NOON: 11,
  EVENING: 17,
};

interface DayStat {
  date: string;
  expected: number;
  taken: number;
}

function shortDay(dateStr: string): string {
  const parts = dateStr.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : dateStr;
}

export function computeAdherence(props: Omit<AdherenceMeterProps, "largeText">) {
  const { activePeriods, checkins, todayStr, startDateStr, daysSupply, currentHour } =
    props;
  const endDateStr = addDaysIso(startDateStr, Math.max(1, daysSupply) - 1);

  const days: DayStat[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const date = addDaysIso(todayStr, -i);
    const inCourse = date >= startDateStr && date <= endDateStr;
    const isToday = date === todayStr;
    const isTaken = (p: DosePeriod) =>
      checkins[getCheckinKey(date, p)]?.taken === true;
    const countedPeriods = !inCourse
      ? []
      : isToday
        ? activePeriods.filter(
            (p) => currentHour >= PERIOD_START_HOUR[p] || isTaken(p),
          )
        : activePeriods;
    days.push({
      date,
      expected: countedPeriods.length,
      taken: countedPeriods.filter(isTaken).length,
    });
  }

  const expectedTotal = days.reduce((s, d) => s + d.expected, 0);
  const takenTotal = days.reduce((s, d) => s + d.taken, 0);
  const percent =
    expectedTotal > 0 ? Math.round((takenTotal / expectedTotal) * 100) : null;

  return { days, expectedTotal, takenTotal, percent };
}

function encouragement(percent: number | null, taken: number): {
  text: string;
  tone: "good" | "ok" | "low" | "none";
} {
  if (percent === null) {
    return {
      text: "Chưa có cữ thuốc nào cần theo dõi trong tuần này.",
      tone: "none",
    };
  }
  if (taken === 0) {
    return {
      text: "Chưa ghi nhận cữ nào. Bấm “Đã uống” sau mỗi lần uống để người thân theo dõi nhé.",
      tone: "none",
    };
  }
  if (percent >= 85) {
    return {
      text: `Bạn đã uống đều ${percent}% cữ thuốc — rất tốt!`,
      tone: "good",
    };
  }
  if (percent >= 60) {
    return {
      text: `Bạn đã uống ${percent}% cữ thuốc — khá tốt, cố gắng không bỏ cữ nào nhé.`,
      tone: "ok",
    };
  }
  return {
    text: `Bạn mới uống ${percent}% cữ thuốc trong tuần — hãy uống đúng giờ để thuốc có tác dụng tốt nhất.`,
    tone: "low",
  };
}

const TONE_STYLES = {
  good: { bar: "bg-[#16A34A]", text: "text-safe-fg", chip: "badge-safe" },
  ok: { bar: "bg-primary", text: "text-primary", chip: "badge-safe" },
  low: { bar: "bg-[#F97316]", text: "text-warning-fg", chip: "badge-warning" },
  none: { bar: "bg-primary", text: "text-ink-muted", chip: "badge-mild" },
} as const;

export function AdherenceMeter(props: AdherenceMeterProps) {
  const { days, expectedTotal, takenTotal, percent } = computeAdherence(props);
  const msg = encouragement(percent, takenTotal);
  const style = TONE_STYLES[msg.tone];
  const large = Boolean(props.largeText);

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-primary">
            <HeartPulse className="h-4 w-4" aria-hidden />
            <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
              Mức độ uống thuốc đều đặn trong tuần
            </h2>
          </div>
          <p
            className={`mt-2 font-semibold ${style.text} ${
              large ? "text-lg" : "text-sm"
            }`}
          >
            {msg.text}
          </p>

          <div
            className="mt-3 h-3 w-full overflow-hidden rounded-full bg-accent"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent ?? 0}
            aria-label="Tỷ lệ cữ thuốc đã uống trong tuần"
          >
            <div
              className={`h-full rounded-full transition-all ${style.bar}`}
              style={{ width: `${percent ?? 0}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-ink-muted">
            Đã uống {takenTotal}/{expectedTotal} cữ trong 7 ngày gần nhất
          </p>
        </div>

        <div className="flex shrink-0 items-end gap-3 sm:flex-col sm:items-end">
          <p className="stat-num text-4xl font-bold text-ink">
            {percent === null ? "—" : `${percent}%`}
          </p>
          <div className="flex gap-1" aria-hidden>
            {days.map((d) => {
              const full = d.expected > 0 && d.taken === d.expected;
              const partial = d.taken > 0 && d.taken < d.expected;
              return (
                <div key={d.date} className="flex flex-col items-center gap-1">
                  <span
                    title={`${shortDay(d.date)}: ${d.taken}/${d.expected} cữ`}
                    className={`h-6 w-3.5 rounded-sm border ${
                      d.expected === 0
                        ? "border-border bg-bg-subtle"
                        : full
                          ? "border-[#16A34A] bg-[#16A34A]"
                          : partial
                            ? "border-[#FDBA74] bg-[#FDBA74]"
                            : "border-border bg-white"
                    }`}
                  />
                  <span className="text-[9px] text-ink-muted">
                    {shortDay(d.date).slice(0, 2)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
