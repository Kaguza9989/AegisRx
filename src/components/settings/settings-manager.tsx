"use client";

import { useState } from "react";
import {
  Activity,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Zap,
} from "lucide-react";

import type { ApiKey, AuditLog, Clinic } from "@/lib/types";

export interface StressBatchOption {
  id: string;
  batch_number: string;
  drug_name: string;
  expiry_date: string;
  quantity_remaining: number;
  is_expired: boolean;
}

interface AuditVerifyResult {
  valid: boolean;
  totalChecked: number;
  brokenIndex: number | null;
  brokenId: string | null;
  brokenReason: string | null;
  latestHash: string;
  logs: AuditLog[];
}

interface StressTestResult {
  batch_id: string;
  batch_number: string;
  expiry_date: string;
  concurrency: number;
  initial_remaining: number;
  succeeded: number;
  rejected_out_of_stock: number;
  rejected_expired: number;
  rpc_errors: number;
  final_remaining: number;
  negative_stock_occurred: boolean;
  passed_atomic_invariant: boolean;
  duration_ms: number;
}

interface SettingsManagerProps {
  initialClinic: Clinic;
  initialApiKeys: ApiKey[];
  initialAuditLogs: AuditLog[];
  initialBatches: StressBatchOption[];
  recentPrescriptionCodes: string[];
}

function formatDateTimeVi(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export function SettingsManager({
  initialClinic,
  initialApiKeys,
  initialAuditLogs,
  initialBatches,
  recentPrescriptionCodes,
}: SettingsManagerProps) {
  // 1. Clinic & VietQR state
  const [clinicForm, setClinicForm] = useState({
    name: initialClinic.name,
    address: initialClinic.address ?? "",
    phone: initialClinic.phone ?? "",
    bank_bin: initialClinic.bank_bin ?? "970422",
    bank_account: initialClinic.bank_account ?? "0123456789",
    bank_account_name: initialClinic.bank_account_name ?? "PHONG KHAM AEGISRX",
  });
  const [savingClinic, setSavingClinic] = useState(false);
  const [clinicMsg, setClinicMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // 2. API Keys & HL7 FHIR R4 state
  const [apiKeys, setApiKeys] = useState<ApiKey[]>(initialApiKeys);
  const [newKeyName, setNewKeyName] = useState("");
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedRawKey, setRevealedRawKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  const [fhirCode, setFhirCode] = useState(recentPrescriptionCodes[0] ?? "");
  const [fhirApiKeyInput, setFhirApiKeyInput] = useState("");
  const [fhirLoading, setFhirLoading] = useState(false);
  const [fhirOutput, setFhirOutput] = useState<string | null>(null);
  const [fhirError, setFhirError] = useState<string | null>(null);

  // 3. Audit Chain Verifier state
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(initialAuditLogs);
  const [verifyingAudit, setVerifyingAudit] = useState(false);
  const [auditResult, setAuditResult] = useState<AuditVerifyResult | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  // 4. FEFO Stress Test state
  const [batches, setBatches] = useState<StressBatchOption[]>(initialBatches);
  const [selectedBatchId, setSelectedBatchId] = useState(
    initialBatches.find((b) => !b.is_expired && b.quantity_remaining > 0)?.id ??
      initialBatches[0]?.id ??
      "",
  );
  const [concurrency, setConcurrency] = useState(10);
  const [runningStress, setRunningStress] = useState(false);
  const [stressResult, setStressResult] = useState<StressTestResult | null>(null);
  const [stressError, setStressError] = useState<string | null>(null);

  const handleSaveClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingClinic(true);
    setClinicMsg(null);
    try {
      const res = await fetch("/api/settings/clinic", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clinicForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setClinicMsg({
          type: "err",
          text: data.error ?? "Không thể lưu thông tin cơ sở.",
        });
      } else {
        setClinicMsg({
          type: "ok",
          text: "Đã cập nhật thông tin cơ sở & cấu hình VietQR thành công.",
        });
      }
    } catch {
      setClinicMsg({ type: "err", text: "Lỗi mạng khi cập nhật thông tin cơ sở." });
    } finally {
      setSavingClinic(false);
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    setCreatingKey(true);
    setKeyError(null);
    setRevealedRawKey(null);
    try {
      const res = await fetch("/api/settings/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newKeyName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setKeyError(data.error ?? "Không thể tạo API key.");
      } else {
        setApiKeys((prev) => [data.apiKey as ApiKey, ...prev]);
        setRevealedRawKey(data.rawKey as string);
        setFhirApiKeyInput(data.rawKey as string);
        setNewKeyName("");
      }
    } catch {
      setKeyError("Lỗi kết nối khi tạo API key.");
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    setKeyError(null);
    try {
      const res = await fetch(`/api/settings/api-keys/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setKeyError(data.error ?? "Không thể thu hồi khóa.");
      } else {
        setApiKeys((prev) =>
          prev.map((k) => (k.id === id ? (data.apiKey as ApiKey) : k)),
        );
      }
    } catch {
      setKeyError("Lỗi mạng khi thu hồi khóa.");
    }
  };

  const handleCopyRawKey = async () => {
    if (!revealedRawKey) return;
    try {
      await navigator.clipboard.writeText(revealedRawKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleTestFhir = async () => {
    if (!fhirCode.trim() || !fhirApiKeyInput.trim()) return;
    setFhirLoading(true);
    setFhirError(null);
    setFhirOutput(null);
    try {
      const res = await fetch(
        `/api/fhir/prescription/${encodeURIComponent(fhirCode.trim())}`,
        {
          headers: {
            "x-api-key": fhirApiKeyInput.trim(),
          },
        },
      );
      const text = await res.text();
      if (!res.ok) {
        setFhirError(`HTTP ${res.status}: ${text}`);
      } else {
        setFhirOutput(text);
      }
    } catch {
      setFhirError("Lỗi kết nối khi gọi endpoint HL7 FHIR R4.");
    } finally {
      setFhirLoading(false);
    }
  };

  const handleVerifyAudit = async () => {
    setVerifyingAudit(true);
    setAuditError(null);
    try {
      const res = await fetch("/api/settings/audit-verify");
      const data = await res.json();
      if (!res.ok) {
        setAuditError(data.error ?? "Không thể kiểm chứng chuỗi băm.");
      } else {
        const result = data as AuditVerifyResult;
        setAuditResult(result);
        setAuditLogs(result.logs);
      }
    } catch {
      setAuditError("Lỗi mạng khi kiểm chứng chuỗi băm SHA-256.");
    } finally {
      setVerifyingAudit(false);
    }
  };

  const handleRunStressTest = async () => {
    if (!selectedBatchId) return;
    setRunningStress(true);
    setStressError(null);
    setStressResult(null);
    try {
      const res = await fetch("/api/settings/stress-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batch_id: selectedBatchId,
          concurrency,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStressError(data.error ?? "Không thể chạy kiểm thử đồng thời.");
      } else {
        const result = data as StressTestResult;
        setStressResult(result);
        setBatches((prev) =>
          prev.map((b) =>
            b.id === result.batch_id
              ? { ...b, quantity_remaining: result.final_remaining }
              : b,
          ),
        );
      }
    } catch {
      setStressError("Lỗi kết nối khi chạy kiểm thử FEFO nguyên tử.");
    } finally {
      setRunningStress(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border-accent bg-accent px-3 py-1 text-xs font-semibold text-primary">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
          Quản trị Hệ thống · Bảo mật SHA-256 · Chuẩn HL7 FHIR R4
        </span>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
          Cài đặt &amp; Bảo mật Cơ sở
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Cấu hình VietQR phòng khám, cấp phát khóa tích hợp HL7 FHIR R4, kiểm
          chứng tính toàn vẹn chuỗi băm nhật ký và kiểm thử khóa lô nguyên tử.
        </p>
      </div>

      {/* ROW 1: Clinic VietQR + API Keys / HL7 FHIR R4 */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Clinic & VietQR Card */}
        <section className="card p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" aria-hidden />
            <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
              1. Thông tin Cơ sở &amp; VietQR
            </h2>
          </div>

          <form onSubmit={handleSaveClinic} className="mt-4 space-y-3.5 text-sm">
            <div>
              <label className="block text-xs font-semibold text-ink-muted">
                Tên Phòng khám / Nhà thuốc
              </label>
              <input
                type="text"
                required
                value={clinicForm.name}
                onChange={(e) =>
                  setClinicForm((p) => ({ ...p, name: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink-muted">
                  Số điện thoại
                </label>
                <input
                  type="text"
                  value={clinicForm.phone}
                  onChange={(e) =>
                    setClinicForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-muted">
                  Mã BIN Ngân hàng (6 số)
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={clinicForm.bank_bin}
                  onChange={(e) =>
                    setClinicForm((p) => ({
                      ...p,
                      bank_bin: e.target.value.replace(/\D/g, "").slice(0, 6),
                    }))
                  }
                  placeholder="970422"
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted">
                Địa chỉ cơ sở
              </label>
              <input
                type="text"
                value={clinicForm.address}
                onChange={(e) =>
                  setClinicForm((p) => ({ ...p, address: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink-muted">
                  Số tài khoản VietQR
                </label>
                <input
                  type="text"
                  required
                  value={clinicForm.bank_account}
                  onChange={(e) =>
                    setClinicForm((p) => ({ ...p, bank_account: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-muted">
                  Tên chủ tài khoản
                </label>
                <input
                  type="text"
                  required
                  value={clinicForm.bank_account_name}
                  onChange={(e) =>
                    setClinicForm((p) => ({
                      ...p,
                      bank_account_name: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm uppercase text-ink"
                />
              </div>
            </div>

            {clinicMsg ? (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                  clinicMsg.type === "ok"
                    ? "border-safe-fg/30 bg-safe-bg text-safe-fg"
                    : "border-critical-fg/30 bg-critical-bg text-critical-fg"
                }`}
              >
                {clinicMsg.text}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={savingClinic}
              className="btn-primary w-full py-2.5 text-sm"
            >
              {savingClinic ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Đang lưu...
                </>
              ) : (
                "Lưu cấu hình Cơ sở & VietQR"
              )}
            </button>
          </form>
        </section>

        {/* API Keys & HL7 FHIR R4 Card */}
        <section className="card space-y-4 p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" aria-hidden />
              <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                2. API Keys &amp; Liên thông Chuẩn HL7 FHIR R4
              </h2>
            </div>
            <span className="badge bg-accent text-primary border border-border-accent">
              Chỉ lưu SHA-256
            </span>
          </div>

          <form onSubmit={handleCreateApiKey} className="flex gap-2">
            <input
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Tên đối tác tích hợp (VD: Cổng HIS Bệnh viện ĐK Đồng Nai)..."
              className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
            <button
              type="submit"
              disabled={creatingKey || newKeyName.trim().length < 2}
              className="btn-primary shrink-0 text-sm disabled:opacity-50"
            >
              {creatingKey ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Plus className="h-4 w-4" aria-hidden />
              )}
              Cấp API Key
            </button>
          </form>

          {revealedRawKey ? (
            <div className="rounded-lg border border-border-accent bg-accent/60 p-3.5 text-xs">
              <p className="font-bold text-primary">
                Khóa bí mật chỉ hiển thị MỘT LẦN — hãy sao chép ngay:
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 overflow-x-auto rounded bg-bg px-3 py-2 font-mono text-xs font-bold text-ink border border-border">
                  {revealedRawKey}
                </code>
                <button
                  type="button"
                  onClick={handleCopyRawKey}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-3 py-2 font-semibold text-ink hover:bg-bg-subtle"
                >
                  {copiedKey ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-safe-fg" aria-hidden />
                      Đã chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden />
                      Sao chép
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : null}

          {keyError ? (
            <div className="rounded-lg border border-critical-fg/30 bg-critical-bg p-3 text-xs text-critical-fg">
              {keyError}
            </div>
          ) : null}

          {/* API Key List */}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-bg-subtle uppercase text-ink-muted">
                <tr>
                  <th className="px-3 py-2">Tên khóa</th>
                  <th className="px-3 py-2">Tiền tố</th>
                  <th className="px-3 py-2">Trạng thái</th>
                  <th className="px-3 py-2 text-right">Thu hồi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {apiKeys.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-3 py-4 text-center text-ink-muted"
                    >
                      Chưa có API Key nào được cấp.
                    </td>
                  </tr>
                ) : (
                  apiKeys.map((k) => (
                    <tr key={k.id}>
                      <td className="px-3 py-2.5 font-semibold text-ink">
                        {k.name}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-ink-muted">
                        {k.key_prefix}••••••••
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`badge ${
                            k.is_active ? "badge-safe" : "badge-critical"
                          }`}
                        >
                          {k.is_active ? "Đang hoạt động" : "Đã thu hồi"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {k.is_active ? (
                          <button
                            type="button"
                            onClick={() => handleRevokeKey(k.id)}
                            className="inline-flex items-center gap-1 rounded border border-critical-fg/30 px-2 py-1 text-[11px] font-semibold text-critical-fg hover:bg-critical-bg"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden />
                            Thu hồi
                          </button>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Live HL7 FHIR R4 Bundle Tester */}
          <div className="rounded-xl border border-border bg-bg-subtle p-4 space-y-3">
            <div className="flex items-center gap-2">
              <FileCode2 className="h-4 w-4 text-primary" aria-hidden />
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink">
                Kiểm thử Trực tiếp Endpoint HL7 FHIR R4 Bundle
              </h3>
            </div>
            <p className="font-mono text-[11px] text-ink-muted">
              GET /api/fhir/prescription/[code] · Header: x-api-key: agx_live_...
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={fhirCode}
                onChange={(e) => setFhirCode(e.target.value)}
                placeholder="Mã đơn (VD: RX-20261218-XXXX)"
                className="rounded-lg border border-border bg-bg px-3 py-2 font-mono text-xs text-ink"
              />
              <input
                type="password"
                value={fhirApiKeyInput}
                onChange={(e) => setFhirApiKeyInput(e.target.value)}
                placeholder="Dán agx_live_..."
                className="rounded-lg border border-border bg-bg px-3 py-2 font-mono text-xs text-ink"
              />
              <button
                type="button"
                disabled={fhirLoading || !fhirCode.trim() || !fhirApiKeyInput.trim()}
                onClick={handleTestFhir}
                className="btn-primary text-xs disabled:opacity-50"
              >
                {fhirLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  "Xuất FHIR R4 JSON"
                )}
              </button>
            </div>
            {fhirError ? (
              <div className="rounded-lg border border-critical-fg/30 bg-critical-bg p-2.5 font-mono text-[11px] text-critical-fg">
                {fhirError}
              </div>
            ) : null}
            {fhirOutput ? (
              <pre className="max-h-60 overflow-auto rounded-lg border border-border bg-bg p-3 font-mono text-[11px] text-ink">
                {fhirOutput}
              </pre>
            ) : null}
          </div>
        </section>
      </div>

      {/* ROW 2: FEFO Concurrency Stress Test */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-primary" aria-hidden />
            <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
              3. Kiểm thử Chống Âm Kho Nguyên Tử (FEFO Concurrency Stress Test)
            </h2>
          </div>
          <span className="font-mono text-xs text-ink-muted">
            RPC: atomic_deduct_batch_unit (PostgreSQL FOR UPDATE)
          </span>
        </div>

        <p className="text-xs text-ink-muted">
          Bắn đồng thời nhiều yêu cầu trừ kho song song (<code className="font-mono">Promise.all</code>)
          vào cùng một lô thuốc để chứng minh cơ chế khóa dòng nguyên tử ở mức cơ sở dữ liệu
          chặn tuyệt đối xuất âm kho và chặn xuất lô hết hạn.
        </p>

        <div className="grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-7">
            <label className="block text-xs font-semibold text-ink-muted">
              Chọn lô thuốc kiểm thử
            </label>
            <select
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.drug_name} — Lô {b.batch_number} (HSD {b.expiry_date}) — Tồn:{" "}
                  {b.quantity_remaining} {b.is_expired ? "[ĐÃ HẾT HẠN]" : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink-muted">
              Số luồng song song
            </label>
            <input
              type="number"
              min={2}
              max={20}
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-ink"
            />
          </div>

          <div className="flex items-end sm:col-span-3">
            <button
              type="button"
              disabled={runningStress || !selectedBatchId}
              onClick={handleRunStressTest}
              className="btn-primary w-full py-2 text-sm disabled:opacity-50"
            >
              {runningStress ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Đang bắn {concurrency} luồng...
                </>
              ) : (
                <>
                  <Activity className="h-4 w-4" aria-hidden />
                  Chạy Stress Test
                </>
              )}
            </button>
          </div>
        </div>

        {stressError ? (
          <div className="rounded-lg border border-critical-fg/30 bg-critical-bg p-3 text-xs text-critical-fg">
            {stressError}
          </div>
        ) : null}

        {stressResult ? (
          <div
            className={`rounded-xl border p-4 ${
              stressResult.passed_atomic_invariant
                ? "border-safe-fg/40 bg-safe-bg/40"
                : "border-critical-fg/40 bg-critical-bg/40"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-ink">
                {stressResult.passed_atomic_invariant
                  ? "ĐẠT BẤT BIẾN NGUYÊN TỬ — 0% ÂM KHO / 0% RACE CONDITION"
                  : "CẢNH BÁO SAI LỆCH ĐỒNG BỘ"}
              </p>
              <span className="font-mono text-xs text-ink-muted">
                Lô {stressResult.batch_number} · {stressResult.duration_ms} ms
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
              <div className="rounded-lg border border-border bg-bg p-2.5">
                <p className="text-ink-muted">Tồn ban đầu</p>
                <p className="mt-0.5 font-mono text-base font-bold text-ink">
                  {stressResult.initial_remaining}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-bg p-2.5">
                <p className="text-ink-muted">Trừ thành công</p>
                <p className="mt-0.5 font-mono text-base font-bold text-primary">
                  {stressResult.succeeded}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-bg p-2.5">
                <p className="text-ink-muted">Chặn hết hàng</p>
                <p className="mt-0.5 font-mono text-base font-bold text-warning-fg">
                  {stressResult.rejected_out_of_stock}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-bg p-2.5">
                <p className="text-ink-muted">Chặn quá hạn</p>
                <p className="mt-0.5 font-mono text-base font-bold text-critical-fg">
                  {stressResult.rejected_expired}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-bg p-2.5">
                <p className="text-ink-muted">Tồn cuối cùng</p>
                <p className="mt-0.5 font-mono text-base font-bold text-safe-fg">
                  {stressResult.final_remaining}
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* ROW 3: SHA-256 Audit Chain Integrity Verifier */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
              <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
                4. Kiểm chứng Chuỗi băm Nhật ký SHA-256 Bất biến
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Mỗi bản ghi được nối bằng <code className="font-mono">prev_hash</code> và
              băm lại toàn bộ từ bản ghi GENESIS để phát hiện mọi hành vi sửa xóa trái phép.
            </p>
          </div>
          <button
            type="button"
            disabled={verifyingAudit}
            onClick={handleVerifyAudit}
            className="btn-primary shrink-0 text-sm"
          >
            {verifyingAudit ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Đang kiểm chứng...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" aria-hidden />
                Kiểm chứng toàn vẹn Chuỗi băm
              </>
            )}
          </button>
        </div>

        {auditError ? (
          <div className="m-5 rounded-lg border border-critical-fg/30 bg-critical-bg p-3 text-xs text-critical-fg">
            {auditError}
          </div>
        ) : null}

        {auditResult ? (
          <div
            className={`mx-5 mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
              auditResult.valid
                ? "border-safe-fg/40 bg-safe-bg/50 text-safe-fg"
                : "border-critical-fg/40 bg-critical-bg/50 text-critical-fg"
            }`}
          >
            {auditResult.valid ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            ) : (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            )}
            <div>
              <p className="font-bold">
                {auditResult.valid
                  ? `CHUỖI BĂM TOÀN VẸN 100% — Đã xác minh ${auditResult.totalChecked} bản ghi nối tiếp từ GENESIS`
                  : `PHÁT HIỆN ĐỨT GÃY TẠI BẢN GHI #${auditResult.brokenIndex}: ${auditResult.brokenReason}`}
              </p>
              <p className="mt-0.5 font-mono text-[11px] opacity-90">
                Latest Hash: {auditResult.latestHash}
              </p>
            </div>
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-y border-border bg-bg-subtle uppercase text-ink-muted">
              <tr>
                <th className="px-4 py-2.5">Thời điểm</th>
                <th className="px-4 py-2.5">Hành động</th>
                <th className="px-4 py-2.5">Tác nhân</th>
                <th className="px-4 py-2.5">Prev Hash → Record Hash (SHA-256)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-bg-subtle/60">
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-muted">
                    {formatDateTimeVi(log.created_at)}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded border border-border bg-bg-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-ink">{log.actor_label}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-ink-muted">
                    <span className="text-ink-muted/80">
                      {log.prev_hash === "GENESIS"
                        ? "GENESIS"
                        : `${log.prev_hash.slice(0, 10)}…`}
                    </span>{" "}
                    →{" "}
                    <span className="font-semibold text-primary">
                      {log.record_hash.slice(0, 18)}…
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}