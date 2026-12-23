"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Gauge,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatDateTimeVi, formatNumberVi } from "@/lib/format-vi";

interface LatencyItem {
  subsystem: string;
  latencyMs: number;
  slaMs: number;
}

interface WorkflowFunnel {
  patientsTotal: number;
  prescriptionsTotal: number;
  dispensedCount: number;
  draftCount: number;
  cancelledCount: number;
  completionRatePercent: number;
  cdssConfirmedCount: number;
  iotSyncedCount: number;
  drDrillsCount: number;
  lastDrDrillAt: string | null;
}

interface SecurityAlert {
  id: string;
  severity: "SAFE" | "WARNING" | "CRITICAL";
  title: string;
  detail: string;
}

interface MetricsPayload {
  measuredAt: string;
  slaTargetMs: number;
  latencies: LatencyItem[];
  workflowFunnel: WorkflowFunnel;
  securityAlerts: SecurityAlert[];
}

interface DrDrillPayload {
  passed: boolean;
  rtoMs: number;
  rpoLabel: string;
  snapshotSha256: string;
  snapshotSizeBytes: number;
  auditRecordHash: string | null;
  steps: Array<{ step: string; passed: boolean; detail: string }>;
  snapshotBundle: Record<string, unknown>;
}

export function ObservabilityDashboard() {
  const [metrics, setMetrics] = useState<MetricsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [runningDrill, setRunningDrill] = useState(false);
  const [drillResult, setDrillResult] = useState<DrDrillPayload | null>(null);
  const [drillError, setDrillError] = useState<string | null>(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/observability/metrics", {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể tải chỉ số quan sát hệ thống.");
      } else {
        setMetrics(data as MetricsPayload);
      }
    } catch {
      setError("Lỗi kết nối khi đo độ trễ và chỉ số chất lượng hệ thống.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      try {
        const res = await fetch("/api/observability/metrics", {
          cache: "no-store",
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error ?? "Không thể tải chỉ số quan sát hệ thống.");
        } else {
          setMetrics(data as MetricsPayload);
        }
      } catch {
        if (!cancelled) {
          setError("Lỗi kết nối khi đo độ trễ và chỉ số chất lượng hệ thống.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRunDrDrill = async () => {
    setRunningDrill(true);
    setDrillError(null);
    try {
      const res = await fetch("/api/observability/dr-drill", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setDrillError(
          data.error ?? "Diễn tập sao lưu & phục hồi không thành công.",
        );
      } else {
        setDrillResult(data as DrDrillPayload);
        void loadMetrics();
      }
    } catch {
      setDrillError("Lỗi mạng khi chạy diễn tập sao lưu & phục hồi.");
    } finally {
      setRunningDrill(false);
    }
  };

  const handleDownloadSnapshot = () => {
    if (!drillResult) return;
    const blob = new Blob(
      [JSON.stringify(drillResult.snapshotBundle, null, 2)],
      { type: "application/json;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aegisrx-backup-${new Date().toISOString().slice(0, 10)}-${drillResult.snapshotSha256.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const apiLatency =
    metrics?.latencies.find((l) => l.subsystem === "Tổng phản hồi API")
      ?.latencyMs ?? 0;
  const safetyLatency =
    metrics?.latencies.find((l) => l.subsystem.startsWith("Safety Engine"))
      ?.latencyMs ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-surface-highlight px-3 py-1 text-xs font-semibold text-primary-accessible">
            <Gauge className="h-3.5 w-3.5" aria-hidden />
            <span>Quản trị Chất lượng · Quan sát Hệ thống · DR Drill</span>
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
            Độ trễ, Tỷ lệ Hoàn tất Luồng khám, Bảo mật &amp; Sao lưu Phục hồi
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Giám sát trực tiếp SLA độ trễ (&lt; 300 ms), hiệu suất hoàn tất đơn FEFO,
            toàn vẹn chuỗi băm SHA-256 và diễn tập sao lưu / phục hồi không phá hủy.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadMetrics()}
          className="btn-outline shrink-0 text-xs"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          )}
          Đo lại chỉ số trực tiếp
        </button>
      </div>

      {error ? (
        <div className="rounded-lg border border-[#fecaca] bg-critical-bg p-4 text-xs font-semibold text-critical-fg">
          {error}
        </div>
      ) : null}

      {/* 4 KPI tổng quan */}
      <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
        <div className="bg-surface-highlight p-4">
          <p className="text-xs font-medium text-ink-muted">
            Độ trễ Safety Engine
          </p>
          <p className="stat-num mt-1 font-mono text-2xl font-bold text-primary-accessible">
            {loading ? "..." : `${safetyLatency} ms`}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Mục tiêu SLA: &lt; 300 ms (Tổng API: {apiLatency} ms)
          </p>
        </div>

        <div className="bg-bg p-4">
          <p className="text-xs font-medium text-ink-muted">
            Tỷ lệ hoàn tất luồng khám
          </p>
          <p className="stat-num mt-1 font-mono text-2xl font-bold text-safe-fg">
            {loading
              ? "..."
              : `${metrics?.workflowFunnel.completionRatePercent ?? 100}%`}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            {formatNumberVi(metrics?.workflowFunnel.dispensedCount ?? 0)} đơn đã xuất kho FEFO
          </p>
        </div>

        <div className="bg-bg p-4">
          <p className="text-xs font-medium text-ink-muted">
            Lượt bác sĩ xác nhận CDSS &amp; IoT
          </p>
          <p className="stat-num mt-1 font-mono text-2xl font-bold text-ink">
            {loading
              ? "..."
              : formatNumberVi(
                  (metrics?.workflowFunnel.cdssConfirmedCount ?? 0) +
                    (metrics?.workflowFunnel.iotSyncedCount ?? 0),
                )}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            CDSS: {metrics?.workflowFunnel.cdssConfirmedCount ?? 0} · IoT sạch:{" "}
            {metrics?.workflowFunnel.iotSyncedCount ?? 0}
          </p>
        </div>

        <div className="bg-bg p-4">
          <p className="text-xs font-medium text-ink-muted">
            Diễn tập Sao lưu / Phục hồi
          </p>
          <p className="stat-num mt-1 font-mono text-2xl font-bold text-ink">
            {loading
              ? "..."
              : `${metrics?.workflowFunnel.drDrillsCount ?? 0} lần`}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-ink-muted">
            {metrics?.workflowFunnel.lastDrDrillAt
              ? `Gần nhất: ${formatDateTimeVi(metrics.workflowFunnel.lastDrDrillAt)}`
              : "Chưa chạy diễn tập hôm nay"}
          </p>
        </div>
      </div>

      {/* Hàng giữa: Biểu đồ độ trễ + Phễu hoàn tất luồng khám */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="card p-5 lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                <Activity className="h-4 w-4 text-primary" aria-hidden />
                Độ trễ thực tế theo từng phân hệ (ms)
              </h2>
              <p className="text-xs text-ink-muted">
                Đo trực tiếp trên máy chủ tại thời điểm{" "}
                {metrics ? formatDateTimeVi(metrics.measuredAt) : "đang tải..."}
              </p>
            </div>
            <span
              className={`badge ${
                apiLatency <= 300 ? "badge-safe" : "badge-warning"
              }`}
            >
              {apiLatency <= 300 ? "Đạt chuẩn SLA" : "Cần tối ưu mạng"}
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics?.latencies ?? []}
                margin={{ top: 12, right: 16, left: 0, bottom: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="subsystem"
                  tick={{ fontSize: 10.5, fill: "#475569" }}
                  interval={0}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#475569" }}
                  unit=" ms"
                  width={62}
                />
                <Tooltip />
                <ReferenceLine
                  y={300}
                  stroke="#B91C1C"
                  strokeDasharray="4 4"
                  label={{
                    value: "Ngưỡng SLA 300ms",
                    fontSize: 10,
                    fill: "#B91C1C",
                  }}
                />
                <Bar
                  dataKey="latencyMs"
                  name="Độ trễ đo thực tế (ms)"
                  fill="#0284C7"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center gap-2">
            <Workflow className="h-4 w-4 text-primary" aria-hidden />
            <h2 className="text-sm font-bold text-ink">
              Phễu &amp; Chất lượng Hoàn tất Luồng khám
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between font-semibold text-ink">
                <span>1. Tiếp nhận hồ sơ bệnh nhân</span>
                <span className="font-mono">
                  {metrics?.workflowFunnel.patientsTotal ?? 0} hồ sơ
                </span>
              </div>
              <div className="mt-1 h-2 w-full rounded-full bg-bg-subtle">
                <div className="h-full w-full rounded-full bg-primary" />
              </div>
            </div>

            <div>
              <div className="flex justify-between font-semibold text-ink">
                <span>2. Đánh giá an toàn &amp; khởi tạo đơn</span>
                <span className="font-mono">
                  {metrics?.workflowFunnel.prescriptionsTotal ?? 0} đơn
                </span>
              </div>
              <div className="mt-1 h-2 w-full rounded-full bg-bg-subtle">
                <div className="h-full w-[92%] rounded-full bg-primary" />
              </div>
            </div>

            <div>
              <div className="flex justify-between font-semibold text-ink">
                <span>3. Xuất kho FEFO nguyên tử hoàn tất</span>
                <span className="font-mono text-safe-fg">
                  {metrics?.workflowFunnel.dispensedCount ?? 0} đơn (
                  {metrics?.workflowFunnel.completionRatePercent ?? 100}%)
                </span>
              </div>
              <div className="mt-1 h-2 w-full rounded-full bg-bg-subtle">
                <div
                  className="h-full rounded-full bg-safe-fg"
                  style={{
                    width: `${metrics?.workflowFunnel.completionRatePercent ?? 100}%`,
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <div className="rounded-lg border border-border bg-bg-subtle p-2.5">
                <p className="text-[11px] text-ink-muted">Đơn đang lưu nháp</p>
                <p className="mt-0.5 font-mono text-base font-bold text-ink">
                  {metrics?.workflowFunnel.draftCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-bg-subtle p-2.5">
                <p className="text-[11px] text-ink-muted">
                  Đơn hủy &amp; đã hoàn kho
                </p>
                <p className="mt-0.5 font-mono text-base font-bold text-ink">
                  {metrics?.workflowFunnel.cancelledCount ?? 0}
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Hàng dưới: Cảnh báo bảo mật + Diễn tập Sao lưu / Phục hồi */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="card p-5 lg:col-span-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
            <h2 className="text-sm font-bold text-ink">
              Cảnh báo Bảo mật &amp; Kiểm định Toàn vẹn Chuỗi băm
            </h2>
          </div>

          <div className="space-y-2.5">
            {(metrics?.securityAlerts ?? []).map((alert) => (
              <div
                key={alert.id}
                className={`rounded-lg border p-3.5 text-xs ${
                  alert.severity === "CRITICAL"
                    ? "border-[#fecaca] bg-critical-bg/60"
                    : alert.severity === "WARNING"
                      ? "border-[#fde68a] bg-warning-bg/60"
                      : "border-[#bbf7d0] bg-safe-bg/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 font-bold text-ink">
                    {alert.severity === "CRITICAL" ? (
                      <ShieldAlert
                        className="h-4 w-4 text-critical-fg"
                        aria-hidden
                      />
                    ) : alert.severity === "WARNING" ? (
                      <AlertTriangle
                        className="h-4 w-4 text-warning-fg"
                        aria-hidden
                      />
                    ) : (
                      <CheckCircle2
                        className="h-4 w-4 text-safe-fg"
                        aria-hidden
                      />
                    )}
                    {alert.title}
                  </p>
                  <span
                    className={`badge ${
                      alert.severity === "CRITICAL"
                        ? "badge-critical"
                        : alert.severity === "WARNING"
                          ? "badge-warning"
                          : "badge-safe"
                    }`}
                  >
                    {alert.severity === "CRITICAL"
                      ? "Nguy hiểm"
                      : alert.severity === "WARNING"
                        ? "Lưu ý"
                        : "Đạt chuẩn"}
                  </span>
                </div>
                <p className="mt-1 text-ink-muted">{alert.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="card p-5 lg:col-span-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                <DatabaseBackup className="h-4 w-4 text-primary" aria-hidden />
                Diễn tập Sao lưu &amp; Phục hồi Thảm họa (DR Drill)
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Chụp Snapshot không chứa khóa mật, ký SHA-256 và chạy phục hồi kiểm thử
                khóa ngoại / bất biến kho FEFO.
              </p>
            </div>

            <button
              type="button"
              disabled={runningDrill}
              onClick={handleRunDrDrill}
              className="btn-primary text-xs"
            >
              {runningDrill ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  Đang diễn tập DR...
                </>
              ) : (
                <>
                  <DatabaseBackup className="h-3.5 w-3.5" aria-hidden />
                  Chạy diễn tập Sao lưu &amp; Phục hồi
                </>
              )}
            </button>
          </div>

          {drillError ? (
            <div className="rounded-md border border-[#fecaca] bg-critical-bg px-3.5 py-2.5 text-xs font-semibold text-critical-fg">
              {drillError}
            </div>
          ) : null}

          {drillResult ? (
            <div className="space-y-3 rounded-xl border border-border-accent bg-surface-highlight/70 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`badge ${
                    drillResult.passed ? "badge-safe" : "badge-critical"
                  }`}
                >
                  {drillResult.passed
                    ? "Diễn tập Phục hồi ĐẠT 100%"
                    : "Phát hiện lỗi toàn vẹn"}
                </span>
                <span className="font-mono font-semibold text-ink">
                  RTO: {drillResult.rtoMs} ms · RPO: {drillResult.rpoLabel}
                </span>
              </div>

              <div className="space-y-2">
                {drillResult.steps.map((s) => (
                  <div
                    key={s.step}
                    className="rounded-lg border border-border bg-bg p-2.5"
                  >
                    <p className="flex items-center gap-1.5 font-bold text-ink">
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          s.passed ? "text-safe-fg" : "text-critical-fg"
                        }`}
                        aria-hidden
                      />
                      {s.step}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                      {s.detail}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                <span className="font-mono text-[11px] text-ink-muted">
                  SHA-256: {drillResult.snapshotSha256.slice(0, 22)}...
                </span>
                <button
                  type="button"
                  onClick={handleDownloadSnapshot}
                  className="btn-outline min-h-[34px] px-3 py-1 text-xs"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden />
                  Tải gói sao lưu JSON (.json)
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-bg-subtle p-6 text-center text-xs text-ink-muted">
              Bấm <strong>Chạy diễn tập Sao lưu &amp; Phục hồi</strong> để kiểm tra
              khả năng trích xuất bản sao lưu sạch, đối chiếu toàn vẹn khóa ngoại,
              RTO/RPO và ghi biên bản diễn tập vào nhật ký SHA-256.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
