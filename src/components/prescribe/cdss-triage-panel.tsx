"use client";

import { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  FlaskConical,
  HelpCircle,
  Loader2,
  ShieldAlert,
  Stethoscope,
} from "lucide-react";

import {
  STANDARD_OUTPATIENT_LABS,
  type CdssAssistReport,
  type RecentLabRecord,
} from "@/lib/clinical/cdss-assist";

interface CdssTriagePanelProps {
  patientId: string;
  patientName: string;
  diagnosisNote: string;
  symptomNote: string;
  doctorName: string;
  doctorLicense: string;
}

export function CdssTriagePanel({
  patientId,
  patientName,
  diagnosisNote,
  symptomNote,
  doctorName,
  doctorLicense,
}: CdssTriagePanelProps) {
  const [selectedLabs, setSelectedLabs] = useState<string[]>([
    "CBC",
    "AST_ALT",
  ]);
  const [simulatedRecentLabs, setSimulatedRecentLabs] = useState<
    RecentLabRecord[]
  >([]);
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [report, setReport] = useState<CdssAssistReport | null>(null);

  // Bước xác nhận bắt buộc của nhân viên y tế
  const [checkedQuestionIds, setCheckedQuestionIds] = useState<string[]>([]);
  const [decision, setDecision] = useState<
    "APPROVED" | "MODIFIED" | "OVERRIDDEN"
  >("APPROVED");
  const [clinicianNote, setClinicianNote] = useState("");
  const [humanAckChecked, setHumanAckChecked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmResult, setConfirmResult] = useState<{
    record_hash: string;
    confirmed_at: string;
  } | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const toggleLab = (code: string) => {
    setConfirmResult(null);
    setSelectedLabs((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const runCdssEvaluation = async (customRecent?: RecentLabRecord[], customPlanned?: string[]) => {
    if (!patientId) return;
    setEvaluating(true);
    setEvalError(null);
    setConfirmResult(null);
    setConfirmError(null);
    setHumanAckChecked(false);

    const labsToSend = customPlanned ?? selectedLabs;
    const recentToSend = customRecent ?? simulatedRecentLabs;

    try {
      const res = await fetch("/api/clinical-assist/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          diagnosisNote,
          symptomNote,
          plannedLabCodes: labsToSend,
          recentLabs: recentToSend,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.report) {
        setEvalError(data.error ?? "Không thể phân tích hồ sơ CDSS lúc này.");
      } else {
        const nextReport = data.report as CdssAssistReport;
        setReport(nextReport);
        setCheckedQuestionIds(
          nextReport.screeningQuestions
            .filter((q) => q.priority === "HIGH")
            .map((q) => q.id),
        );
      }
    } catch {
      setEvalError("Lỗi kết nối khi gọi công cụ hỗ trợ lâm sàng CDSS.");
    } finally {
      setEvaluating(false);
    }
  };

  const handleDemoDuplicateLabs = () => {
    const demoPlanned = ["HBA1C", "LIPID_PANEL", "AST_ALT", "CREATININE_EGFR"];
    const demoRecent: RecentLabRecord[] = [
      {
        labCode: "HBA1C",
        daysAgo: 18,
        recordedSource: "Phiếu xét nghiệm ngoại trú cách đây 18 ngày",
      },
      {
        labCode: "LIPID_PANEL",
        daysAgo: 10,
        recordedSource: "Sổ khám sức khỏe định kỳ cách đây 10 ngày",
      },
    ];
    setSelectedLabs(demoPlanned);
    setSimulatedRecentLabs(demoRecent);
    void runCdssEvaluation(demoRecent, demoPlanned);
  };

  const handleRemoveDuplicateLabs = () => {
    if (!report) return;
    const dupCodes = new Set(
      report.labFindings
        .filter((f) => f.status !== "APPROPRIATE")
        .map((f) => f.labCode),
    );
    const cleaned = selectedLabs.filter((c) => !dupCodes.has(c));
    setSelectedLabs(cleaned);
    setDecision("MODIFIED");
    void runCdssEvaluation(simulatedRecentLabs, cleaned);
  };

  const handleClinicianConfirm = async () => {
    if (!report || !humanAckChecked) return;
    setConfirming(true);
    setConfirmError(null);

    const approvedLabs = report.labFindings
      .filter((f) => f.status === "APPROPRIATE" || decision === "OVERRIDDEN")
      .map((f) => f.labCode);
    const removedDup = report.labFindings
      .filter((f) => f.status !== "APPROPRIATE" && decision !== "OVERRIDDEN")
      .map((f) => f.labCode);

    const allSources = Array.from(
      new Set([
        report.triage.evidenceSource,
        ...report.historySummary.map((h) => h.evidenceSource),
        ...report.screeningQuestions.map((q) => q.evidenceSource),
        ...report.labFindings.map((l) => l.guidelineSource),
      ]),
    );

    try {
      const res = await fetch("/api/clinical-assist/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          clinicianName: doctorName || "Bác sĩ phụ trách",
          clinicianLicense: doctorLicense,
          decision,
          triageLevel: report.triage.level,
          approvedLabs,
          removedDuplicateLabs: removedDup,
          checkedQuestionIds,
          clinicianNote,
          sourcesSnapshot: allSources,
          reasoningSummary: `${report.triage.labelVi} — ${report.triage.reasoning}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setConfirmError(
          data.error ?? "Không thể lưu xác nhận của nhân viên y tế.",
        );
      } else {
        setConfirmResult({
          record_hash: data.record_hash,
          confirmed_at: data.confirmed_at,
        });
      }
    } catch {
      setConfirmError("Lỗi mạng khi ghi nhận xác nhận chuyên môn.");
    } finally {
      setConfirming(false);
    }
  };

  return (
    <section className="card overflow-hidden border-border-accent bg-bg">
      <div className="border-b border-border bg-surface-highlight px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-4 w-4 text-primary" aria-hidden />
            <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
              Trợ lý Hỗ trợ Lâm sàng (CDSS · Tóm tắt hồ sơ · Triage · Lọc trùng XN)
            </h2>
          </div>
          <span className="badge border border-border-accent bg-bg text-primary-accessible">
            Chỉ hỗ trợ — Bắt buộc bác sĩ xác nhận
          </span>
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Tóm tắt bệnh sử của <strong className="text-ink">{patientName || "bệnh nhân"}</strong>,
          phân loại ưu tiên khám (Triage), gợi ý câu hỏi sàng lọc và phát hiện trùng lặp chỉ định xét nghiệm kèm nguồn tham chiếu.
        </p>
      </div>

      <div className="space-y-4 p-5">
        {/* Chọn xét nghiệm cận lâm sàng dự kiến chỉ định */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-ink">
              Chỉ định xét nghiệm dự kiến (để kiểm tra trùng lặp chu kỳ):
            </p>
            <button
              type="button"
              onClick={handleDemoDuplicateLabs}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-border-accent hover:bg-surface-highlight hover:text-primary"
            >
              <FlaskConical className="h-3 w-3" aria-hidden />
              Thử tình huống trùng HbA1c &amp; Mỡ máu
            </button>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {STANDARD_OUTPATIENT_LABS.map((lab) => {
              const active = selectedLabs.includes(lab.code);
              return (
                <button
                  key={lab.code}
                  type="button"
                  onClick={() => toggleLab(lab.code)}
                  aria-pressed={active}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-primary bg-surface-highlight font-semibold text-primary-accessible"
                      : "border-border bg-bg text-ink-muted hover:border-border-accent hover:text-ink"
                  }`}
                >
                  {lab.name.split(" (")[0]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!patientId || evaluating}
            onClick={() => void runCdssEvaluation()}
            className="btn-primary text-xs"
          >
            {evaluating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                Đang tổng hợp bệnh sử &amp; đối chiếu...
              </>
            ) : (
              <>
                <FileSearch className="h-3.5 w-3.5" aria-hidden />
                Phân tích Tóm tắt hồ sơ · Triage · Rà trùng Xét nghiệm
              </>
            )}
          </button>
          {simulatedRecentLabs.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSimulatedRecentLabs([]);
                void runCdssEvaluation([]);
              }}
              className="btn-outline px-2.5 py-1.5 text-xs"
            >
              Xóa dữ liệu XN giả lập
            </button>
          ) : null}
        </div>

        {evalError ? (
          <div className="rounded-md border border-[#fecaca] bg-critical-bg px-3.5 py-2.5 text-xs font-medium text-critical-fg">
            {evalError}
          </div>
        ) : null}

        {report ? (
          <div className="space-y-4 border-t border-border pt-4">
            {/* Tuyên bố giới hạn trách nhiệm rõ ràng */}
            <div className="rounded-lg border border-border-accent bg-surface-highlight/70 px-3.5 py-2.5 text-[11px] leading-5 text-ink">
              <strong>Nguyên tắc an toàn:</strong> {report.disclaimer}
            </div>

            {/* 1. Phân loại Triage */}
            <div
              className={`rounded-lg border p-3.5 ${
                report.triage.level === "EMERGENCY"
                  ? "border-[#fecaca] bg-critical-bg/70"
                  : report.triage.level === "URGENT"
                    ? "border-[#fde68a] bg-warning-bg/70"
                    : "border-[#bbf7d0] bg-safe-bg/60"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  {report.triage.level === "EMERGENCY" ? (
                    <AlertOctagon className="h-4 w-4 text-critical-fg" aria-hidden />
                  ) : report.triage.level === "URGENT" ? (
                    <AlertTriangle className="h-4 w-4 text-warning-fg" aria-hidden />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-safe-fg" aria-hidden />
                  )}
                  Phân loại Triage: {report.triage.labelVi}
                </p>
                <span className="font-mono text-[10px] text-ink-muted">
                  Nguồn: {report.triage.evidenceSource}
                </span>
              </div>
              <p className="mt-1 text-xs text-ink">{report.triage.reasoning}</p>
              <ul className="mt-1.5 list-inside list-disc text-xs text-ink-muted">
                {report.triage.triggers.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>

            {/* 2. Tóm tắt bệnh sử có dẫn nguồn */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink">
                1. Tóm tắt bệnh sử &amp; yếu tố nguy cơ (kèm lý giải &amp; nguồn)
              </h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {report.historySummary.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-border bg-bg-subtle/60 p-3 text-xs"
                  >
                    <p className="font-bold text-ink">{item.category}</p>
                    <p className="mt-0.5 font-medium text-ink">{item.summary}</p>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      <strong>Giải thích:</strong> {item.reasoning}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-primary-accessible">
                      <BookOpen className="h-3 w-3 shrink-0" aria-hidden />
                      Nguồn: {item.evidenceSource}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* 3. Gợi ý câu hỏi sàng lọc */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink">
                2. Câu hỏi sàng lọc gợi ý bác sĩ khai thác thêm
              </h3>
              <div className="space-y-1.5">
                {report.screeningQuestions.map((q) => {
                  const checked = checkedQuestionIds.includes(q.id);
                  return (
                    <label
                      key={q.id}
                      className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-bg p-2.5 text-xs hover:bg-surface-highlight/40"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setCheckedQuestionIds((prev) =>
                            prev.includes(q.id)
                              ? prev.filter((id) => id !== q.id)
                              : [...prev, q.id],
                          )
                        }
                        className="mt-0.5 h-4 w-4 rounded border-border text-primary"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <HelpCircle
                            className="h-3.5 w-3.5 shrink-0 text-primary"
                            aria-hidden
                          />
                          <span className="font-semibold text-ink">
                            {q.question}
                          </span>
                          {q.priority === "HIGH" ? (
                            <span className="badge badge-warning">Quan trọng</span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-[11px] text-ink-muted">
                          Mục đích: {q.clinicalPurpose} ·{" "}
                          <span className="text-primary-accessible">
                            Nguồn: {q.evidenceSource}
                          </span>
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* 4. Phát hiện trùng lặp xét nghiệm */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-ink">
                  3. Rà soát trùng lặp xét nghiệm ({report.duplicateLabCount} cảnh báo trùng)
                </h3>
                {report.duplicateLabCount > 0 ? (
                  <button
                    type="button"
                    onClick={handleRemoveDuplicateLabs}
                    className="rounded-md border border-warning-fg/30 bg-warning-bg px-2.5 py-1 text-[11px] font-bold text-warning-fg hover:bg-orange-100"
                  >
                    Bỏ các xét nghiệm bị trùng chu kỳ
                  </button>
                ) : null}
              </div>

              {report.labFindings.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Chưa chọn xét nghiệm cận lâm sàng nào trong phiên khám này.
                </p>
              ) : (
                <div className="space-y-2">
                  {report.labFindings.map((f, idx) => {
                    const isDup = f.status !== "APPROPRIATE";
                    return (
                      <div
                        key={`${f.labCode}-${idx}`}
                        className={`rounded-lg border p-3 text-xs ${
                          isDup
                            ? "border-[#fde68a] bg-warning-bg/60"
                            : "border-[#bbf7d0] bg-safe-bg/40"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-ink">{f.labName}</span>
                          <span
                            className={`badge ${
                              isDup ? "badge-warning" : "badge-safe"
                            }`}
                          >
                            {isDup
                              ? `Trùng chu kỳ (< ${f.minRetestDays} ngày)`
                              : "Hợp lý"}
                          </span>
                        </div>
                        <p className="mt-1 text-ink">
                          <strong>Lý giải:</strong> {f.reasoning}
                        </p>
                        <p className="mt-0.5 font-medium text-ink">
                          <strong>Khuyến nghị:</strong> {f.recommendation}
                        </p>
                        <p className="mt-0.5 text-[10px] text-primary-accessible">
                          Nguồn tham chiếu: {f.guidelineSource}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 5. Bước xác nhận bắt buộc của nhân viên y tế & lưu vết SHA-256 */}
            <div className="rounded-xl border border-border-accent bg-surface-highlight/80 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-primary-accessible">
                <ClipboardCheck className="h-4 w-4" aria-hidden />
                4. Xác nhận chuyên môn của nhân viên y tế &amp; Lưu vết giải thích
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted">
                    Quyết định của bác sĩ / nhân viên y tế
                  </label>
                  <select
                    value={decision}
                    onChange={(e) =>
                      setDecision(
                        e.target.value as "APPROVED" | "MODIFIED" | "OVERRIDDEN",
                      )
                    }
                    className="mt-1 w-full rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs text-ink"
                  >
                    <option value="APPROVED">
                      Đồng ý tóm tắt &amp; chỉ định xét nghiệm hợp lệ
                    </option>
                    <option value="MODIFIED">
                      Đã điều chỉnh / lược bỏ xét nghiệm trùng lặp
                    </option>
                    <option value="OVERRIDDEN">
                      Giữ chỉ định xét nghiệm lặp lại (có lý do lâm sàng cấp tính)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted">
                    Ghi chú lâm sàng khi xác nhận (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={clinicianNote}
                    onChange={(e) => setClinicianNote(e.target.value)}
                    placeholder="VD: Đã hỏi kỹ tiền sử dị ứng, bỏ HbA1c trùng..."
                    className="mt-1 w-full rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs text-ink"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={humanAckChecked}
                  onChange={(e) => setHumanAckChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border text-primary"
                />
                <span>
                  Tôi (<strong>{doctorName || "Bác sĩ kê đơn"}</strong>
                  {doctorLicense ? `, GPHN ${doctorLicense}` : ""}) xác nhận đã trực
                  tiếp rà soát bản tóm tắt bệnh sử, mức phân loại Triage, các câu
                  hỏi sàng lọc và danh sách xét nghiệm trước khi ra quyết định.
                </span>
              </label>

              {confirmError ? (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-critical-fg">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {confirmError}
                </p>
              ) : null}

              {confirmResult ? (
                <div className="rounded-lg border border-[#bbf7d0] bg-safe-bg px-3.5 py-2.5 text-xs text-safe-fg">
                  <p className="font-bold">
                    Đã xác nhận &amp; ghi vết chuỗi băm SHA-256 thành công
                  </p>
                  <p className="mt-0.5 font-mono text-[11px]">
                    Mã băm audit: {confirmResult.record_hash.slice(0, 24)}...
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!humanAckChecked || confirming}
                  onClick={handleClinicianConfirm}
                  className="btn-primary text-xs disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {confirming ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      Đang ghi nhật ký SHA-256...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      Xác nhận chuyên môn &amp; Lưu vết giải thích / nguồn
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
