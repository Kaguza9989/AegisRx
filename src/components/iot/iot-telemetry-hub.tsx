"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Droplets,
  Filter,
  HeartPulse,
  Loader2,
  Play,
  Radio,
  Save,
  ShieldCheck,
  Square,
  Watch,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  buildPresetIotScenario,
  processIotTelemetryStream,
  type IotMetricType,
  type RawIotSample,
} from "@/lib/clinical/iot-noise-filter";
import type { Patient } from "@/lib/types";

interface IotTelemetryHubProps {
  patients: Patient[];
}

const METRIC_META: Record<
  IotMetricType,
  {
    label: string;
    unit: string;
    deviceDefault: string;
    upperWarn: number;
    lowerWarn: number;
    yDomain: [number, number];
  }
> = {
  HEART_RATE: {
    label: "Nhịp tim liên tục (PPG / ECG)",
    unit: "BPM",
    deviceDefault: "Vòng đeo y tế AegisBand PPG-BLE v2",
    upperWarn: 105,
    lowerWarn: 52,
    yDomain: [15, 175],
  },
  BLOOD_PRESSURE: {
    label: "Huyết áp tự động (Vòng bít BLE)",
    unit: "mmHg",
    deviceDefault: "Máy đo huyết áp Bluetooth BLE- Cuff Pro",
    upperWarn: 140,
    lowerWarn: 90,
    yDomain: [45, 210],
  },
  BLOOD_GLUCOSE: {
    label: "Đường huyết liên tục (CGM 5 phút/mẫu)",
    unit: "mmol/L",
    deviceDefault: "Cảm biến đường huyết liên tục CGM-Sensor 14d",
    upperWarn: 10.0,
    lowerWarn: 3.9,
    yDomain: [0, 18],
  },
};

export function IotTelemetryHub({ patients }: IotTelemetryHubProps) {
  const [selectedPatientId, setSelectedPatientId] = useState(
    patients[0]?.id ?? "",
  );
  const [metric, setMetric] = useState<IotMetricType>("HEART_RATE");
  const [samples, setSamples] = useState<RawIotSample[]>(() =>
    buildPresetIotScenario("HEART_RATE", "FALSE_ALARM_SPIKE"),
  );
  const [streaming, setStreaming] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncBanner, setSyncBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const meta = METRIC_META[metric];

  const handleSelectMetric = (nextMetric: IotMetricType) => {
    setStreaming(false);
    setMetric(nextMetric);
    setSamples(buildPresetIotScenario(nextMetric, "FALSE_ALARM_SPIKE"));
    setSyncBanner(null);
  };

  const handleApplyScenario = (
    sc: "NORMAL_WITH_NOISE" | "FALSE_ALARM_SPIKE" | "TRUE_CLINICAL_ALERT",
  ) => {
    setStreaming(false);
    setSamples(buildPresetIotScenario(metric, sc));
    setSyncBanner(null);
  };

  // Mô phỏng thu thập luồng dữ liệu liên tục thời gian thực kèm nhiễu ngẫu nhiên
  useEffect(() => {
    if (!streaming) return;
    const timer = setInterval(() => {
      setSamples((prev) => {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, "0");
        const mm = String(now.getMinutes()).padStart(2, "0");
        const ss = String(now.getSeconds()).padStart(2, "0");
        const injectSpike = Math.random() < 0.22;

        let primary = 75;
        let secondary: number | undefined;
        if (metric === "HEART_RATE") {
          primary = injectSpike
            ? 144
            : Math.round(73 + (Math.random() - 0.5) * 8);
        } else if (metric === "BLOOD_PRESSURE") {
          primary = injectSpike
            ? 176
            : Math.round(123 + (Math.random() - 0.5) * 8);
          secondary = injectSpike
            ? 106
            : Math.round(79 + (Math.random() - 0.5) * 6);
        } else {
          primary = injectSpike
            ? 13.4
            : Math.round((6.2 + (Math.random() - 0.5) * 0.7) * 10) / 10;
        }

        const nextSample: RawIotSample = {
          id: `live-${now.getTime()}`,
          timestamp: now.toISOString(),
          timeLabel: `${hh}:${mm}:${ss}`,
          primaryValue: primary,
          secondaryValue: secondary,
          signalQuality: injectSpike ? 66 : 96,
          motionDetected: injectSpike,
        };
        return [...prev.slice(-15), nextSample];
      });
    }, 1800);
    return () => clearInterval(timer);
  }, [streaming, metric]);

  const summary = useMemo(
    () => processIotTelemetryStream(metric, samples),
    [metric, samples],
  );

  const chartData = useMemo(
    () =>
      summary.points.map((pt) => ({
        time: pt.timeLabel,
        rawPrimary: pt.primaryValue,
        filteredPrimary: pt.filteredPrimary,
        outcome: pt.outcome,
      })),
    [summary],
  );

  const handleSyncToClinicRecord = async () => {
    if (!selectedPatientId) return;
    setSyncing(true);
    setSyncBanner(null);
    try {
      const res = await fetch("/api/iot/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: selectedPatientId,
          deviceName: meta.deviceDefault,
          metric,
          samples,
          persistToPatientVitals: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncBanner({
          type: "err",
          text: data.error ?? "Không thể đồng bộ dữ liệu IoT đã lọc nhiễu.",
        });
      } else {
        setSyncBanner({
          type: "ok",
          text: `Đã lưu chỉ số sạch vào hồ sơ bệnh nhân & chuỗi băm SHA-256 (chặn ${summary.falseAlarmsSuppressed} báo động giả)${data.audit_record_hash ? ` · Hash ${String(data.audit_record_hash).slice(0, 16)}...` : ""}.`,
        });
      }
    } catch {
      setSyncBanner({
        type: "err",
        text: "Lỗi mạng khi gửi luồng IoT lên máy chủ phòng khám.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const latestLabel =
    summary.latestFilteredPrimary === null
      ? "—"
      : metric === "BLOOD_PRESSURE"
        ? `${summary.latestFilteredPrimary}/${summary.latestFilteredSecondary ?? 80} mmHg`
        : `${summary.latestFilteredPrimary} ${meta.unit}`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-surface-highlight px-3 py-1 text-xs font-semibold text-primary-accessible">
            <Watch className="h-3.5 w-3.5" aria-hidden />
            <span>Thiết bị đeo &amp; IoT Y tế · Bộ lọc nhiễu DSP 3 tầng</span>
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
            Thu thập Sinh hiệu Liên tục &amp; Lọc Báo động Giả
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Tự động lọc nhiễu tuột cảm biến, gai nhiễu vận động (Rolling Median + EMA)
            và chỉ kích hoạt cảnh báo khi bất thường duy trì liên tiếp ≥ 2 chu kỳ.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStreaming((prev) => !prev)}
            className={streaming ? "btn-outline text-xs border-critical-fg text-critical-fg" : "btn-outline text-xs"}
          >
            {streaming ? (
              <>
                <Square className="h-3.5 w-3.5" aria-hidden />
                Dừng luồng trực tiếp
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 text-primary" aria-hidden />
                Phát luồng cảm biến trực tiếp
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!selectedPatientId || syncing}
            onClick={handleSyncToClinicRecord}
            className="btn-primary text-xs"
          >
            {syncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden />
            )}
            Đồng bộ chỉ số sạch vào Hồ sơ
          </button>
        </div>
      </div>

      {syncBanner ? (
        <div
          className={`rounded-lg border px-4 py-3 text-xs font-semibold ${
            syncBanner.type === "ok"
              ? "border-[#bbf7d0] bg-safe-bg text-safe-fg"
              : "border-[#fecaca] bg-critical-bg text-critical-fg"
          }`}
        >
          {syncBanner.text}
        </div>
      ) : null}

      {/* Chọn bệnh nhân & loại cảm biến IoT */}
      <div className="card grid gap-4 p-4 md:grid-cols-12">
        <div className="md:col-span-4">
          <label className="block text-xs font-bold text-ink">
            Bệnh nhân gắn thiết bị theo dõi
          </label>
          <select
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            className="input-field mt-1.5"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name} {p.birth_year ? `(${p.birth_year})` : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-8">
          <p className="text-xs font-bold text-ink">
            Kênh thiết bị IoT y tế đang kết nối
          </p>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
            {(
              [
                { id: "HEART_RATE", label: "Nhịp tim (PPG/ECG)", icon: HeartPulse },
                { id: "BLOOD_PRESSURE", label: "Huyết áp (BLE Cuff)", icon: Activity },
                { id: "BLOOD_GLUCOSE", label: "Đường huyết (CGM)", icon: Droplets },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = metric === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectMetric(item.id)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    active
                      ? "border-primary bg-surface-highlight text-primary-accessible"
                      : "border-border bg-bg text-ink hover:border-border-accent"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4 ô chỉ số KPI bộ lọc nhiễu */}
      <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
        <div className="bg-surface-highlight p-4">
          <p className="text-xs font-medium text-ink-muted">
            Chỉ số sạch sau lọc nhiễu
          </p>
          <p className="stat-num mt-1 font-mono text-2xl font-bold text-primary-accessible">
            {latestLabel}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">{meta.deviceDefault}</p>
        </div>

        <div className="bg-bg p-4">
          <p className="text-xs font-medium text-ink-muted">
            Báo động giả đã chặn
          </p>
          <p className="stat-num mt-1 font-mono text-2xl font-bold text-safe-fg">
            {summary.falseAlarmsSuppressed} mẫu
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Trong đó {summary.artifactsRejected} mẫu lỗi/tuột cảm biến
          </p>
        </div>

        <div className="bg-bg p-4">
          <p className="text-xs font-medium text-ink-muted">
            Cảnh báo thật đã xác thực
          </p>
          <p
            className={`stat-num mt-1 font-mono text-2xl font-bold ${
              summary.verifiedAlertsCount > 0 ? "text-critical-fg" : "text-ink"
            }`}
          >
            {summary.verifiedAlertsCount} lượt
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Yêu cầu duy trì ≥ 2 mẫu bất thường liên tiếp
          </p>
        </div>

        <div className="bg-bg p-4">
          <p className="text-xs font-medium text-ink-muted">
            Kết luận luồng theo dõi
          </p>
          <div className="mt-1.5">
            <span
              className={`badge ${
                summary.overallStatus === "CRITICAL"
                  ? "badge-critical"
                  : summary.overallStatus === "WARNING"
                    ? "badge-warning"
                    : "badge-safe"
              }`}
            >
              {summary.overallStatus === "CRITICAL"
                ? "Báo động Nguy hiểm"
                : summary.overallStatus === "WARNING"
                  ? "Cần lưu ý theo dõi"
                  : "An toàn (Đã khử nhiễu)"}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-[11px] text-ink-muted">
            {summary.statusSummaryVi}
          </p>
        </div>
      </div>

      {/* Biểu đồ so sánh Tín hiệu thô vs Tín hiệu sau lọc nhiễu */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Filter className="h-4 w-4 text-primary" aria-hidden />
              Biểu đồ đối chiếu: Tín hiệu cảm biến thô vs Tín hiệu sạch sau lọc Median + EMA
            </h2>
            <p className="text-xs text-ink-muted">
              Các gai nhọn màu cam (tín hiệu thô nhiễu vận động/lỏng cảm biến) bị bộ lọc triệt tiêu để không gây báo động giả.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleApplyScenario("FALSE_ALARM_SPIKE")}
              className="rounded-md border border-border-accent bg-surface-highlight px-2.5 py-1 text-xs font-semibold text-primary-accessible hover:bg-accent"
            >
              Kịch bản 1: Nhiễu cử động &amp; tuột cảm biến (Chặn báo động giả)
            </button>
            <button
              type="button"
              onClick={() => handleApplyScenario("NORMAL_WITH_NOISE")}
              className="rounded-md border border-border bg-bg px-2.5 py-1 text-xs font-semibold text-ink hover:bg-bg-subtle"
            >
              Kịch bản 2: Sinh hoạt bình thường
            </button>
            <button
              type="button"
              onClick={() => handleApplyScenario("TRUE_CLINICAL_ALERT")}
              className="rounded-md border border-[#fecaca] bg-critical-bg/50 px-2.5 py-1 text-xs font-semibold text-critical-fg hover:bg-critical-bg"
            >
              Kịch bản 3: Bất thường bệnh lý thật (Phát cảnh báo)
            </button>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 18, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="time" tick={{ fontSize: 11, fill: "#475569" }} />
              <YAxis
                domain={meta.yDomain}
                tick={{ fontSize: 11, fill: "#475569" }}
                unit={` ${meta.unit}`}
                width={76}
              />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine
                y={meta.upperWarn}
                stroke="#C2410C"
                strokeDasharray="4 4"
                label={{ value: `Ngưỡng trên (${meta.upperWarn})`, fontSize: 10, fill: "#C2410C" }}
              />
              <ReferenceLine
                y={meta.lowerWarn}
                stroke="#A16207"
                strokeDasharray="4 4"
                label={{ value: `Ngưỡng dưới (${meta.lowerWarn})`, fontSize: 10, fill: "#A16207" }}
              />
              <Line
                type="monotone"
                dataKey="rawPrimary"
                name={`Tín hiệu thô (${meta.unit})`}
                stroke="#F97316"
                strokeWidth={1.6}
                strokeDasharray="4 4"
                dot={{ r: 3 }}
              />
              <Line
                type="monotone"
                dataKey="filteredPrimary"
                name={`Tín hiệu sau lọc nhiễu (${meta.unit})`}
                stroke="#0284C7"
                strokeWidth={2.8}
                connectNulls
                dot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Nhật ký chi tiết từng mẫu đo & quyết định của bộ lọc */}
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-bg-subtle font-semibold text-ink-muted">
              <tr>
                <th className="px-3 py-2">Thời điểm</th>
                <th className="px-3 py-2">Số đo thô</th>
                <th className="px-3 py-2">Chất lượng cảm biến</th>
                <th className="px-3 py-2">Sau lọc nhiễu</th>
                <th className="px-3 py-2">Phân loại bộ lọc</th>
                <th className="px-3 py-2">Giải thích kỹ thuật</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {summary.points.map((pt) => (
                <tr key={pt.id}>
                  <td className="px-3 py-2 font-mono text-ink">{pt.timeLabel}</td>
                  <td className="px-3 py-2 font-mono font-semibold text-ink">
                    {metric === "BLOOD_PRESSURE"
                      ? `${pt.primaryValue}/${pt.secondaryValue ?? "—"}`
                      : pt.primaryValue}{" "}
                    {meta.unit}
                  </td>
                  <td className="px-3 py-2 font-mono text-ink-muted">
                    {pt.signalQuality}%{pt.motionDetected ? " · Cử động" : ""}
                  </td>
                  <td className="px-3 py-2 font-mono font-bold text-primary-accessible">
                    {pt.filteredPrimary === null
                      ? "Đã loại bỏ"
                      : metric === "BLOOD_PRESSURE"
                        ? `${pt.filteredPrimary}/${pt.filteredSecondary ?? 80} ${meta.unit}`
                        : `${pt.filteredPrimary} ${meta.unit}`}
                  </td>
                  <td className="px-3 py-2">
                    {pt.outcome === "CLEAN_NORMAL" ? (
                      <span className="badge badge-safe">
                        <CheckCircle2 className="h-3 w-3" aria-hidden />
                        Hợp lệ
                      </span>
                    ) : pt.outcome === "SUPPRESSED_FALSE_ALARM" ? (
                      <span className="badge border border-border-accent bg-surface-highlight text-primary-accessible">
                        <ShieldCheck className="h-3 w-3" aria-hidden />
                        Chặn báo động giả
                      </span>
                    ) : pt.outcome === "SENSOR_ARTIFACT_REJECTED" ? (
                      <span className="badge border border-border bg-bg-subtle text-ink-muted">
                        <Cpu className="h-3 w-3" aria-hidden />
                        Loại nhiễu cảm biến
                      </span>
                    ) : pt.outcome === "VERIFIED_WARNING" ? (
                      <span className="badge badge-warning">
                        <AlertTriangle className="h-3 w-3" aria-hidden />
                        Cảnh báo thật
                      </span>
                    ) : (
                      <span className="badge badge-critical">
                        <AlertOctagon className="h-3 w-3" aria-hidden />
                        Nguy hiểm thật
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-ink-muted">{pt.reasonVi}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex items-center gap-2 rounded-lg border border-border bg-bg-subtle px-4 py-2.5 text-xs text-ink-muted">
        <Radio className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <span>
          Chuẩn tương thích: hỗ trợ đồng bộ JSON/FHIR Observation từ thiết bị BLE chuẩn IEEE 11073
          (Nhịp tim PPG, Vòng bít huyết áp tự động, CGM đường huyết liên tục).
        </span>
      </div>
    </div>
  );
}
