"use client";

import { useEffect, useRef, useState } from "react";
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
    <div ref={containerRef} className="h-[188px] w-full">
      {chartWidth > 0 ? (
        <LineChart
          width={chartWidth}
          height={188}
          data={data}
          margin={{ top: 10, right: 12, left: -24, bottom: 2 }}
        >
          <CartesianGrid
            stroke="#E2E8F0"
            strokeDasharray="2 2"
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
            contentStyle={{
              backgroundColor: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "6px",
              boxShadow: "none",
              fontSize: "12px",
              color: "#0F172A",
            }}
            labelStyle={{ fontWeight: 700, marginBottom: "4px" }}
          />
          <Line
            type="monotone"
            dataKey="prescriptions"
            name="Đơn đã kê"
            stroke="#0284C7"
            strokeWidth={2}
            dot={{ r: 2.5, fill: "#0284C7", strokeWidth: 0 }}
            activeDot={{ r: 4.5, fill: "#0284C7", stroke: "#E0F2FE", strokeWidth: 3 }}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="alerts"
            name="Lượt cảnh báo"
            stroke="#D97706"
            strokeWidth={1.75}
            strokeDasharray="4 3"
            dot={{ r: 2, fill: "#D97706", strokeWidth: 0 }}
            activeDot={{ r: 4, fill: "#D97706", stroke: "#FEF3C7", strokeWidth: 3 }}
            isAnimationActive={false}
          />
        </LineChart>
      ) : (
        <div className="flex h-full items-center justify-center rounded border border-dashed border-border bg-bg-subtle text-xs text-ink-muted">
          Đang hiển thị biểu đồ...
        </div>
      )}
    </div>
  );
}
