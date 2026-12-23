/**
 * Bộ lọc nhiễu tín hiệu Thiết bị đeo & IoT Y tế (100% xác định — Deterministic DSP).
 * Gồm 3 tầng bảo vệ để chống báo động giả (False Alarm Suppression):
 *  1. Cổng loại bỏ nhiễu vật lý & tuột cảm biến (Artifact & Signal Quality Gate)
 *  2. Bộ lọc Trung vị trượt 3 điểm + Trung bình trượt hàm mũ (Rolling Median + EMA)
 *  3. Cổng xác nhận duy trì liên tiếp (>= 2 mẫu bất thường sau lọc mới phát cảnh báo)
 */

export type IotMetricType = "HEART_RATE" | "BLOOD_PRESSURE" | "BLOOD_GLUCOSE";

export interface RawIotSample {
  id: string;
  timestamp: string;
  timeLabel: string;
  /** Nhịp tim (BPM), Huyết áp tâm thu (mmHg) hoặc Đường huyết (mmol/L) */
  primaryValue: number;
  /** Huyết áp tâm trương (mmHg) — chỉ dùng cho BLOOD_PRESSURE */
  secondaryValue?: number | null;
  /** Chất lượng tiếp xúc cảm biến PPG / vòng bít / điện cực CGM (0 - 100%) */
  signalQuality: number;
  /** Cờ vận động mạnh từ gia tốc kế thiết bị đeo */
  motionDetected?: boolean;
}

export type SampleFilterOutcome =
  | "CLEAN_NORMAL"
  | "SENSOR_ARTIFACT_REJECTED"
  | "SUPPRESSED_FALSE_ALARM"
  | "VERIFIED_WARNING"
  | "VERIFIED_CRITICAL";

export interface FilteredIotPoint extends RawIotSample {
  filteredPrimary: number | null;
  filteredSecondary: number | null;
  rawWouldAlert: boolean;
  outcome: SampleFilterOutcome;
  reasonVi: string;
}

export interface IotStreamSummary {
  metric: IotMetricType;
  totalSamples: number;
  validSamples: number;
  artifactsRejected: number;
  falseAlarmsSuppressed: number;
  verifiedAlertsCount: number;
  latestFilteredPrimary: number | null;
  latestFilteredSecondary: number | null;
  overallStatus: "NORMAL" | "WARNING" | "CRITICAL";
  statusSummaryVi: string;
  points: FilteredIotPoint[];
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function medianOf(arr: number[]): number {
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 !== 0 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function classifyMetricThresholds(
  metric: IotMetricType,
  primary: number,
  secondary?: number | null,
): "NORMAL" | "WARNING" | "CRITICAL" {
  if (metric === "HEART_RATE") {
    if (primary >= 130 || primary <= 42) return "CRITICAL";
    if (primary >= 105 || primary <= 52) return "WARNING";
    return "NORMAL";
  }
  if (metric === "BLOOD_PRESSURE") {
    const dia = secondary ?? 80;
    if (primary >= 180 || dia >= 110 || primary < 80 || dia < 50) {
      return "CRITICAL";
    }
    if (primary >= 140 || dia >= 90 || primary < 90 || dia < 60) {
      return "WARNING";
    }
    return "NORMAL";
  }
  // BLOOD_GLUCOSE (mmol/L)
  if (primary >= 13.9 || primary < 3.0) return "CRITICAL";
  if (primary > 10.0 || primary < 3.9) return "WARNING";
  return "NORMAL";
}

function isPhysiologicalArtifact(
  metric: IotMetricType,
  s: RawIotSample,
): string | null {
  if (s.signalQuality < 45) {
    return `Chất lượng tiếp xúc cảm biến thấp (${s.signalQuality}% < 45%) — nghi lỏng dây đeo / điện cực.`;
  }
  if (metric === "HEART_RATE") {
    if (s.primaryValue < 25 || s.primaryValue > 235) {
      return `Giá trị nhịp tim ${s.primaryValue} BPM nằm ngoài ngưỡng sinh lý thực tế.`;
    }
  } else if (metric === "BLOOD_PRESSURE") {
    const dia = s.secondaryValue ?? 0;
    if (s.primaryValue < 50 || s.primaryValue > 280 || dia < 30 || dia > 180) {
      return `Số đo huyết áp ${s.primaryValue}/${dia} mmHg vượt giới hạn đo chuẩn của vòng bít.`;
    }
    if (s.primaryValue - dia < 12) {
      return `Hiệu áp tâm thu – tâm trương quá hẹp (${s.primaryValue - dia} mmHg) do cử động tay khi bơm khí.`;
    }
  } else {
    if (s.primaryValue < 1.1 || s.primaryValue > 35) {
      return `Giá trị cảm biến CGM ${s.primaryValue} mmol/L nằm ngoài dải đo điện hóa hợp lệ.`;
    }
  }
  return null;
}

function spikeThresholdFor(metric: IotMetricType): number {
  if (metric === "HEART_RATE") return 28;
  if (metric === "BLOOD_PRESSURE") return 26;
  return 2.6;
}

export function processIotTelemetryStream(
  metric: IotMetricType,
  samples: RawIotSample[],
): IotStreamSummary {
  const alpha = 0.42;
  const spikeLimit = spikeThresholdFor(metric);

  // Bước 1: Đánh dấu mẫu nhiễu cảm biến cứng
  const artifactReasons = samples.map((s) => isPhysiologicalArtifact(metric, s));

  // Thu thập các mẫu hợp lệ để tính trung vị trượt 3 điểm
  const validIndices: number[] = [];
  samples.forEach((_, idx) => {
    if (!artifactReasons[idx]) validIndices.push(idx);
  });

  const medianPrimaryByIdx = new Map<number, number>();
  const medianSecondaryByIdx = new Map<number, number | null>();
  const isolatedSpikeByIdx = new Map<number, boolean>();

  validIndices.forEach((sampleIdx, pos) => {
    const windowIndices = [
      validIndices[Math.max(0, pos - 1)],
      sampleIdx,
      validIndices[Math.min(validIndices.length - 1, pos + 1)],
    ];
    const pVals = windowIndices.map((i) => samples[i].primaryValue);
    const medP = medianOf(pVals);
    medianPrimaryByIdx.set(sampleIdx, medP);

    if (metric === "BLOOD_PRESSURE") {
      const sVals = windowIndices.map(
        (i) => samples[i].secondaryValue ?? 80,
      );
      medianSecondaryByIdx.set(sampleIdx, medianOf(sVals));
    } else {
      medianSecondaryByIdx.set(sampleIdx, null);
    }

    // Phát hiện gai nhiễu đơn lẻ (1 mẫu vọt cao/thấp đột ngột rồi trở về nền ngay)
    const curr = samples[sampleIdx];
    const deltaFromMedian = Math.abs(curr.primaryValue - medP);
    if (
      validIndices.length >= 3 &&
      pos > 0 &&
      pos < validIndices.length - 1 &&
      deltaFromMedian >= spikeLimit
    ) {
      isolatedSpikeByIdx.set(sampleIdx, true);
    }
  });

  let emaP: number | null = null;
  let emaS: number | null = null;
  let consecutiveAbnormal = 0;

  let artifactsRejected = 0;
  let falseAlarmsSuppressed = 0;
  let verifiedAlertsCount = 0;

  const points: FilteredIotPoint[] = samples.map((sample, idx) => {
    const rawBand = classifyMetricThresholds(
      metric,
      sample.primaryValue,
      sample.secondaryValue,
    );
    const rawWouldAlert = rawBand !== "NORMAL";

    const artReason = artifactReasons[idx];
    if (artReason) {
      artifactsRejected += 1;
      if (rawWouldAlert) {
        falseAlarmsSuppressed += 1;
      }
      return {
        ...sample,
        filteredPrimary: emaP !== null ? round1(emaP) : null,
        filteredSecondary: emaS !== null ? round1(emaS) : null,
        rawWouldAlert,
        outcome: "SENSOR_ARTIFACT_REJECTED",
        reasonVi: `${artReason} (Đã chặn báo động giả).`,
      };
    }

    const medP = medianPrimaryByIdx.get(idx) ?? sample.primaryValue;
    const medS = medianSecondaryByIdx.get(idx) ?? null;

    emaP = emaP === null ? medP : alpha * medP + (1 - alpha) * emaP;
    if (medS !== null) {
      emaS = emaS === null ? medS : alpha * medS + (1 - alpha) * emaS;
    }

    const smoothP =
      metric === "BLOOD_GLUCOSE" ? round1(emaP) : Math.round(emaP);
    const smoothS =
      emaS !== null ? Math.round(emaS) : null;

    const filteredBand = classifyMetricThresholds(metric, smoothP, smoothS);
    const isIsolatedSpike = isolatedSpikeByIdx.get(idx) === true;

    if (filteredBand === "NORMAL") {
      consecutiveAbnormal = 0;
      if (rawWouldAlert || isIsolatedSpike) {
        falseAlarmsSuppressed += 1;
        return {
          ...sample,
          filteredPrimary: smoothP,
          filteredSecondary: smoothS,
          rawWouldAlert,
          outcome: "SUPPRESSED_FALSE_ALARM",
          reasonVi: sample.motionDetected
            ? "Nhiễu cử động thoáng qua — tín hiệu sau lọc Median+EMA vẫn trong ngưỡng an toàn (đã chặn báo động giả)."
            : "Dao động đơn lẻ thoáng qua, không lặp lại ở mẫu kế tiếp — đã chặn báo động giả.",
        };
      }

      return {
        ...sample,
        filteredPrimary: smoothP,
        filteredSecondary: smoothS,
        rawWouldAlert,
        outcome: "CLEAN_NORMAL",
        reasonVi: "Tín hiệu ổn định trong ngưỡng sinh lý bình thường.",
      };
    }

    // Tín hiệu sau lọc vượt ngưỡng -> kiểm tra cổng xác nhận duy trì >= 2 mẫu liên tiếp
    consecutiveAbnormal += 1;
    if (consecutiveAbnormal < 2) {
      falseAlarmsSuppressed += 1;
      return {
        ...sample,
        filteredPrimary: smoothP,
        filteredSecondary: smoothS,
        rawWouldAlert: true,
        outcome: "SUPPRESSED_FALSE_ALARM",
        reasonVi:
          "Mẫu đầu tiên vượt ngưỡng — đang chờ mẫu kế tiếp xác nhận để tránh báo động giả.",
      };
    }

    verifiedAlertsCount += 1;
    const outcome: SampleFilterOutcome =
      filteredBand === "CRITICAL" ? "VERIFIED_CRITICAL" : "VERIFIED_WARNING";

    return {
      ...sample,
      filteredPrimary: smoothP,
      filteredSecondary: smoothS,
      rawWouldAlert: true,
      outcome,
      reasonVi:
        filteredBand === "CRITICAL"
          ? `Cảnh báo NGUY HIỂM đã xác thực qua ${consecutiveAbnormal} chu kỳ đo liên tiếp — cần bác sĩ can thiệp.`
          : `Cảnh báo CẦN LƯU Ý duy trì ${consecutiveAbnormal} chu kỳ liên tiếp — cần theo dõi sát.`,
    };
  });

  const validPoints = points.filter((p) => p.filteredPrimary !== null);
  const lastValid = validPoints[validPoints.length - 1] ?? null;

  let overallStatus: "NORMAL" | "WARNING" | "CRITICAL" = "NORMAL";
  if (lastValid) {
    if (lastValid.outcome === "VERIFIED_CRITICAL") overallStatus = "CRITICAL";
    else if (lastValid.outcome === "VERIFIED_WARNING") overallStatus = "WARNING";
  }

  const statusSummaryVi =
    overallStatus === "CRITICAL"
      ? "Cảnh báo sinh hiệu nguy hiểm kéo dài đã xác thực sau lọc nhiễu — cần liên hệ người bệnh ngay."
      : overallStatus === "WARNING"
        ? "Sinh hiệu duy trì ngoài ngưỡng mục tiêu qua nhiều mẫu liên tiếp — cần bác sĩ rà soát."
        : `Sinh hiệu ổn định (${falseAlarmsSuppressed} dao động nhiễu/báo động giả đã được bộ lọc tự động triệt tiêu).`;

  return {
    metric,
    totalSamples: samples.length,
    validSamples: samples.length - artifactsRejected,
    artifactsRejected,
    falseAlarmsSuppressed,
    verifiedAlertsCount,
    latestFilteredPrimary: lastValid?.filteredPrimary ?? null,
    latestFilteredSecondary: lastValid?.filteredSecondary ?? null,
    overallStatus,
    statusSummaryVi,
    points,
  };
}

export function buildPresetIotScenario(
  metric: IotMetricType,
  scenario: "NORMAL_WITH_NOISE" | "FALSE_ALARM_SPIKE" | "TRUE_CLINICAL_ALERT",
): RawIotSample[] {
  const baseMs = Date.now() - 11 * 5 * 60 * 1000;
  const makeTime = (i: number) => {
    const d = new Date(baseMs + i * 5 * 60 * 1000);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return { iso: d.toISOString(), label: `${hh}:${mm}` };
  };

  if (metric === "HEART_RATE") {
    const values =
      scenario === "NORMAL_WITH_NOISE"
        ? [74, 76, 75, 78, 77, 112, 76, 75, 74, 76, 75, 74]
        : scenario === "FALSE_ALARM_SPIKE"
          ? [73, 75, 148, 74, 76, 18, 75, 138, 76, 74, 75, 74]
          : [78, 84, 96, 112, 124, 134, 138, 136, 140, 139, 137, 138];

    return values.map((v, i) => {
      const t = makeTime(i);
      const isLowQ = scenario === "FALSE_ALARM_SPIKE" && i === 5;
      const isMotion = v >= 135 && scenario !== "TRUE_CLINICAL_ALERT";
      return {
        id: `hr-${i}`,
        timestamp: t.iso,
        timeLabel: t.label,
        primaryValue: v,
        signalQuality: isLowQ ? 24 : isMotion ? 68 : 95,
        motionDetected: isMotion,
      };
    });
  }

  if (metric === "BLOOD_PRESSURE") {
    const pairs: Array<[number, number, number]> =
      scenario === "NORMAL_WITH_NOISE"
        ? [
            [122, 78, 96],
            [124, 80, 95],
            [121, 77, 94],
            [146, 88, 74],
            [123, 79, 96],
            [120, 78, 97],
            [122, 79, 95],
            [125, 81, 94],
          ]
        : scenario === "FALSE_ALARM_SPIKE"
          ? [
              [124, 80, 95],
              [126, 81, 94],
              [188, 112, 70],
              [125, 79, 96],
              [130, 124, 35],
              [123, 80, 95],
              [152, 92, 72],
              [124, 79, 96],
            ]
          : [
              [128, 82, 95],
              [136, 86, 94],
              [148, 94, 95],
              [156, 98, 96],
              [168, 104, 95],
              [182, 112, 96],
              [185, 114, 95],
              [184, 112, 96],
            ];

    return pairs.map(([sys, dia, q], i) => {
      const t = makeTime(i);
      return {
        id: `bp-${i}`,
        timestamp: t.iso,
        timeLabel: t.label,
        primaryValue: sys,
        secondaryValue: dia,
        signalQuality: q,
        motionDetected: q < 78,
      };
    });
  }

  // BLOOD_GLUCOSE (CGM mmol/L)
  const gValues =
    scenario === "NORMAL_WITH_NOISE"
      ? [6.1, 6.3, 6.2, 6.5, 6.4, 10.6, 6.3, 6.2, 6.1, 6.0]
      : scenario === "FALSE_ALARM_SPIKE"
        ? [6.2, 6.1, 2.4, 6.3, 6.2, 0.7, 6.1, 14.5, 6.3, 6.2]
        : [5.8, 5.1, 4.4, 3.7, 3.3, 2.9, 2.8, 2.7, 2.8, 2.7];

  return gValues.map((g, i) => {
    const t = makeTime(i);
    const isDropArtifact = scenario === "FALSE_ALARM_SPIKE" && i === 5;
    return {
      id: `cgm-${i}`,
      timestamp: t.iso,
      timeLabel: t.label,
      primaryValue: g,
      signalQuality: isDropArtifact ? 22 : 94,
      motionDetected:
        scenario === "FALSE_ALARM_SPIKE" && (i === 2 || i === 7),
    };
  });
}
