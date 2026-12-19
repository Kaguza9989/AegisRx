"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface TrendPoint {
  label: string;
  prescriptions: number;
  alerts: number;
}

interface TooltipEntry {
  dataKey?: string | number;
  value?: unknown;
}

function TrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ReadonlyArray<TooltipEntry>;
  label?: string | number;
}): ReactNode {
  if (!active || !payload || payload.length === 0) return null;

  const rx = Number(payload.find((p) => p.dataKey === "prescriptions")?.value ?? 0);
  const alerts = Number(payload.find((p) => p.dataKey === "alerts")?.value ?? 0);
  const ratio = rx > 0 ? Math.round((alerts / rx) * 100) : 0;

  return (
    <div className="min-w-[180px] rounded-lg border border-border bg-white/95 px-3.5 py-3 text-xs shadow-[0_8px_24px_rgba(15,23,42,0.12)] backdrop-blur-sm">
      <p className="mb-2 border-b border-border pb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
        Ngày {label}
      </p>
      <div className="space-y-1.5">
        <p className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-ink-muted">
            <span className="h-2 w-2 rounded-full bg-primary" />
            Đơn đã kê
          </span>
          <span className="stat-num font-bold text-ink">{rx} đơn</span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-ink-muted">
            <span className="h-2 w-2 rounded-full bg-[#F97316]" />
            Cảnh báo đã chặn
          </span>
          <span className="stat-num font-bold text-[#C2410C]">{alerts} lượt</span>
        </p>
      </div>
      <p className="mt-2 border-t border-border pt-1.5 text-[11px] text-ink-muted">
        Tỷ lệ cần lưu ý: <strong className="text-ink">{ratio}%</strong>
      </p>
    </div>
  );
}

const CHART_HEIGHT = 224;

export function OverviewTrendChart({ data }: { data: TrendPoint[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) {
        setChartWidth(next);
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} style={{ height: CHART_HEIGHT }} className="w-full">
      {chartWidth > 0 ? (
        <ComposedChart
          width={chartWidth}
          height={CHART_HEIGHT}
          data={data}
          margin={{ top: 12, right: 14, left: -22, bottom: 2 }}
        >
          <defs>
            <linearGradient id="trendRxFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0284C7" stopOpacity={0.34} />
              <stop offset="100%" stopColor="#0284C7" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="trendAlertFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F97316" stopOpacity={0.32} />
              <stop offset="100%" stopColor="#F97316" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid
            stroke="#E2E8F0"
            strokeDasharray="3 3"
            vertical={false}
          />
          <XAxis
            dataKey="label"
            axisLine={{ stroke: "#E2E8F0" }}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#64748B" }}
          />
          <YAxis
            allowDecimals={false}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#64748B" }}
          />
          <Tooltip
            cursor={{ stroke: "#BAE6FD", strokeWidth: 1.5 }}
            content={(props) => (
              <TrendTooltip
                active={props.active}
                payload={props.payload as ReadonlyArray<TooltipEntry>}
                label={props.label}
              />
            )}
          />
          <Area
            type="monotone"
            dataKey="prescriptions"
            name="Đơn đã kê"
            stroke="#0284C7"
            strokeWidth={2.5}
            fill="url(#trendRxFill)"
            dot={{ r: 3, fill: "#FFFFFF", stroke: "#0284C7", strokeWidth: 2 }}
            activeDot={{ r: 5.5, fill: "#0284C7", stroke: "#E0F2FE", strokeWidth: 3 }}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="alerts"
            name="Cảnh báo đã chặn"
            stroke="#F97316"
            strokeWidth={2.25}
            fill="url(#trendAlertFill)"
            dot={{ r: 3, fill: "#FFFFFF", stroke: "#F97316", strokeWidth: 2 }}
            activeDot={{ r: 5, fill: "#F97316", stroke: "#FFEDD5", strokeWidth: 3 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      ) : (
        <div className="flex h-full items-center justify-center rounded border border-dashed border-border bg-bg-subtle text-xs text-ink-muted">
          Đang hiển thị biểu đồ...
        </div>
      )}
    </div>
  );
}
