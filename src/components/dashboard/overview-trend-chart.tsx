"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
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

  const rx = Number(
    payload.find((p) => p.dataKey === "prescriptions")?.value ?? 0,
  );
  const alerts = Number(
    payload.find((p) => p.dataKey === "alerts")?.value ?? 0,
  );
  const ratio = rx > 0 ? Math.round((alerts / rx) * 100) : 0;

  return (
    <div className="min-w-[192px] rounded-lg border border-border-strong bg-white px-3.5 py-3 text-xs shadow-[var(--shadow-dropdown)]">
      <p className="mb-2 border-b border-border pb-1.5 text-xs font-bold text-ink">
        Ngày {label}
      </p>
      <div className="space-y-1.5">
        <p className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-2 text-ink-muted">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full bg-primary-accessible"
              aria-hidden
            />
            Đơn đã kê
          </span>
          <span className="stat-num font-bold text-ink">{rx} đơn</span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-2 text-ink-muted">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#B45309]"
              aria-hidden
            />
            Cảnh báo đã chặn
          </span>
          <span className="stat-num font-bold text-warning-fg">
            {alerts} lượt
          </span>
        </p>
      </div>
      <p className="mt-2 border-t border-border pt-1.5 text-xs text-ink-muted">
        Tỷ lệ cảnh báo: <strong className="text-ink">{ratio}%</strong>
      </p>
    </div>
  );
}

/** Marker hình vuông cho chuỗi "Cảnh báo đã chặn" giúp phân biệt rõ kể cả khi in đen trắng. */
function AlertSquareDot(props: {
  cx?: number;
  cy?: number;
  index?: number;
}): ReactNode {
  const { cx, cy } = props;
  if (typeof cx !== "number" || typeof cy !== "number") return null;
  return (
    <rect
      x={cx - 3.5}
      y={cy - 3.5}
      width={7}
      height={7}
      rx={1}
      fill="#FFFFFF"
      stroke="#B45309"
      strokeWidth={2}
    />
  );
}

const CHART_HEIGHT = 240;

export function OverviewTrendChart({
  data,
  errorMessage,
}: {
  data: TrendPoint[];
  errorMessage?: string;
}) {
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

  if (errorMessage) {
    return (
      <div className="flex h-[276px] flex-col items-center justify-center rounded-lg border border-[#fecaca] bg-critical-bg p-4 text-center text-critical-fg">
        <AlertCircle className="h-6 w-6 shrink-0" aria-hidden />
        <p className="mt-2 text-sm font-semibold">Không tải được biểu đồ</p>
        <p className="mt-1 text-xs">{errorMessage}</p>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="flex h-[276px] items-center justify-center rounded-lg border border-dashed border-border bg-bg-subtle p-4 text-sm text-ink-muted">
        Chưa có dữ liệu đơn thuốc trong 7 ngày gần đây.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Chú giải lớn, phân biệt bằng cả màu sắc lẫn nét liền/đứt & hình tròn/vuông */}
      <div
        className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-ink"
        aria-label="Chú giải biểu đồ"
      >
        <span className="inline-flex items-center gap-2">
          <svg width="24" height="10" viewBox="0 0 24 10" aria-hidden>
            <line
              x1="0"
              y1="5"
              x2="24"
              y2="5"
              stroke="#0369A1"
              strokeWidth="2.5"
            />
            <circle
              cx="12"
              cy="5"
              r="3.5"
              fill="#FFFFFF"
              stroke="#0369A1"
              strokeWidth="2"
            />
          </svg>
          <span>Đơn đã kê (nét liền · chấm tròn)</span>
        </span>

        <span className="inline-flex items-center gap-2">
          <svg width="24" height="10" viewBox="0 0 24 10" aria-hidden>
            <line
              x1="0"
              y1="5"
              x2="24"
              y2="5"
              stroke="#B45309"
              strokeWidth="2.5"
              strokeDasharray="5 3"
            />
            <rect
              x="8.5"
              y="1.5"
              width="7"
              height="7"
              rx="1"
              fill="#FFFFFF"
              stroke="#B45309"
              strokeWidth="2"
            />
          </svg>
          <span>Cảnh báo đã chặn (nét đứt · ô vuông)</span>
        </span>
      </div>

      <div ref={containerRef} style={{ height: CHART_HEIGHT }} className="w-full">
        {chartWidth > 0 ? (
          <LineChart
            width={chartWidth}
            height={CHART_HEIGHT}
            data={data}
            margin={{ top: 10, right: 16, left: -16, bottom: 4 }}
          >
            <CartesianGrid
              stroke="#E2E8F0"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="label"
              axisLine={{ stroke: "#CBD5E1" }}
              tickLine={false}
              tick={{ fontSize: 12, fill: "#475569" }}
              dy={4}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: "#475569" }}
            />
            <Tooltip
              cursor={{ stroke: "#94A3B8", strokeWidth: 1.5, strokeDasharray: "3 3" }}
              content={(props) => (
                <TrendTooltip
                  active={props.active}
                  payload={props.payload as ReadonlyArray<TooltipEntry>}
                  label={props.label}
                />
              )}
            />
            <Line
              type="linear"
              dataKey="prescriptions"
              name="Đơn đã kê"
              stroke="#0369A1"
              strokeWidth={2.5}
              dot={{
                r: 4,
                fill: "#FFFFFF",
                stroke: "#0369A1",
                strokeWidth: 2,
              }}
              activeDot={{
                r: 6,
                fill: "#0369A1",
                stroke: "#E0F2FE",
                strokeWidth: 3,
              }}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="alerts"
              name="Cảnh báo đã chặn"
              stroke="#B45309"
              strokeWidth={2.5}
              strokeDasharray="6 4"
              dot={(props) => <AlertSquareDot key={props.index} cx={props.cx} cy={props.cy} />}
              activeDot={{
                r: 5.5,
                fill: "#B45309",
                stroke: "#FEF3C7",
                strokeWidth: 3,
              }}
              isAnimationActive={false}
            />
          </LineChart>
        ) : (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-border bg-bg-subtle text-xs text-ink-muted">
            Đang tải biểu đồ...
          </div>
        )}
      </div>
    </div>
  );
}
