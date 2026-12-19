"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Activity, AlertCircle, Droplets, HeartPulse, Loader2 } from "lucide-react";

import { formatDateTimeVi } from "@/lib/format-vi";
import {
  VITAL_LEVEL_BADGE_CLASS,
  VITAL_LEVEL_LABEL_VI,
  buildHomeVital,
  formatVitalValue,
  vitalKindLabel,
  type HomeVital,
  type VitalKind,
} from "@/lib/home-vitals-shared";

interface HomeVitalsCardProps {
  shareToken: string;
  initialVitals: HomeVital[];
  largeText?: boolean;
}

const localListeners = new Set<() => void>();

function subscribeLocal(callback: () => void): () => void {
  localListeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    localListeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function readLocalRaw(storageKey: string): string {
  try {
    return window.localStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}

function parseLocalVitals(raw: string): HomeVital[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as HomeVital[])
      .filter(
        (v) =>
          v &&
          typeof v.id === "string" &&
          typeof v.measured_at === "string" &&
          (v.kind === "BLOOD_PRESSURE" || v.kind === "BLOOD_SUGAR"),
      )
      .map((v) => buildHomeVital({ ...v, source: "local" }));
  } catch {
    return [];
  }
}

const LEVEL_PANEL: Record<HomeVital["level"], string> = {
  NORMAL: "border-[#bbf7d0] bg-safe-bg text-safe-fg",
  WARNING: "border-[#fde68a] bg-warning-bg text-warning-fg",
  CRITICAL: "border-[#fecaca] bg-critical-bg text-critical-fg",
};

export function HomeVitalsCard({
  shareToken,
  initialVitals,
  largeText = false,
}: HomeVitalsCardProps) {
  const storageKey = `aegisrx_home_vitals_${shareToken}`;

  const [kind, setKind] = useState<VitalKind>("BLOOD_PRESSURE");
  const [systolic, setSystolic] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [glucose, setGlucose] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<HomeVital | null>(null);
  const [savedVitals, setSavedVitals] = useState<HomeVital[]>([]);

  const getSnapshot = useCallback(() => readLocalRaw(storageKey), [storageKey]);
  const localRaw = useSyncExternalStore(subscribeLocal, getSnapshot, () => "");

  const allVitals = useMemo(() => {
    const merged = new Map<string, HomeVital>();
    for (const v of parseLocalVitals(localRaw)) merged.set(v.id, v);
    for (const v of initialVitals) merged.set(v.id, v);
    for (const v of savedVitals) merged.set(v.id, v);
    return Array.from(merged.values()).sort(
      (a, b) => Date.parse(b.measured_at) - Date.parse(a.measured_at),
    );
  }, [initialVitals, savedVitals, localRaw]);

  const saveLocally = (vital: HomeVital) => {
    try {
      const current = parseLocalVitals(readLocalRaw(storageKey));
      const next = [vital, ...current].slice(0, 30);
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      localListeners.forEach((l) => l());
    } catch {
      // Thiết bị không cho lưu tạm: bỏ qua
    }
  };

  const resetFields = () => {
    setSystolic("");
    setDiastolic("");
    setGlucose("");
    setNote("");
  };

  const saveAsLocal = (payload: Record<string, unknown>) => {
    const vital = buildHomeVital({
      id: `local-${shareToken.slice(0, 6)}-${Date.now()}`,
      kind,
      systolic: payload.systolic as number | undefined,
      diastolic: payload.diastolic as number | undefined,
      glucose_mmol: payload.glucose_mmol as number | undefined,
      note: payload.note as string | undefined,
      measured_at: new Date().toISOString(),
      source: "local",
    });
    saveLocally(vital);
    setJustSaved(vital);
    resetFields();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setJustSaved(null);

    const payload: Record<string, unknown> = { kind };
    if (kind === "BLOOD_PRESSURE") {
      const sys = Number(systolic);
      const dia = Number(diastolic);
      if (!systolic || !diastolic || !Number.isFinite(sys) || !Number.isFinite(dia)) {
        setError("Vui lòng nhập đủ 2 số huyết áp (số trên và số dưới).");
        return;
      }
      if (sys < 50 || sys > 300 || dia < 30 || dia > 200) {
        setError("Số huyết áp chưa hợp lệ, bạn kiểm tra lại giúp nhé.");
        return;
      }
      if (sys <= dia) {
        setError("Số huyết áp trên phải lớn hơn số dưới.");
        return;
      }
      payload.systolic = Math.round(sys);
      payload.diastolic = Math.round(dia);
    } else {
      const g = Number(glucose.replace(",", "."));
      if (!glucose || !Number.isFinite(g) || g < 0.5 || g > 50) {
        setError("Vui lòng nhập đường huyết hợp lệ (ví dụ 6,5).");
        return;
      }
      payload.glucose_mmol = Math.round(g * 10) / 10;
    }
    if (note.trim()) payload.note = note.trim();

    setSaving(true);
    try {
      const res = await fetch(`/api/pillbox/${shareToken}/vitals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        vital?: HomeVital;
        error?: string;
      };

      if (res.ok && data.vital) {
        setSavedVitals((prev) => [data.vital as HomeVital, ...prev]);
        setJustSaved(data.vital);
        resetFields();
      } else if (res.status >= 400 && res.status < 500) {
        setError(data.error ?? "Số đo chưa hợp lệ.");
      } else {
        saveAsLocal(payload);
      }
    } catch {
      saveAsLocal(payload);
    } finally {
      setSaving(false);
    }
  };

  const inputClass = `w-full rounded-md border border-border bg-white px-3 text-ink focus:border-primary focus:outline-none ${
    largeText ? "py-3 text-lg" : "py-2 text-sm"
  }`;

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center gap-2 border-b border-border bg-surface-highlight/70 px-5 py-4">
        <HeartPulse className="h-5 w-5 text-primary" aria-hidden />
        <div>
          <h2 className="text-base font-bold text-ink">
            Ghi nhanh chỉ số tại nhà
          </h2>
          <p className="text-xs text-ink-muted">
            Dành cho người bị huyết áp, tiểu đường. Bác sĩ sẽ xem được các số đo
            này trước ngày tái khám.
          </p>
        </div>
      </div>

      <div className="grid gap-5 p-5 lg:grid-cols-12">
        <form onSubmit={handleSubmit} className="space-y-3 lg:col-span-5" noValidate>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-bg-subtle p-1">
            {(
              [
                { value: "BLOOD_PRESSURE", label: "Huyết áp", icon: Activity },
                { value: "BLOOD_SUGAR", label: "Đường huyết", icon: Droplets },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = kind === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setKind(tab.value);
                    setError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 font-semibold transition-colors ${
                    largeText ? "py-3 text-base" : "py-2 text-sm"
                  } ${
                    active
                      ? "bg-primary text-white shadow-sm"
                      : "text-ink-muted hover:bg-white hover:text-ink"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {kind === "BLOOD_PRESSURE" ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="vital-systolic"
                  className="mb-1 block text-xs font-semibold text-ink"
                >
                  Số trên (mmHg)
                </label>
                <input
                  id="vital-systolic"
                  inputMode="numeric"
                  autoComplete="off"
                  value={systolic}
                  onChange={(e) => setSystolic(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  placeholder="VD: 130"
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="vital-diastolic"
                  className="mb-1 block text-xs font-semibold text-ink"
                >
                  Số dưới (mmHg)
                </label>
                <input
                  id="vital-diastolic"
                  inputMode="numeric"
                  autoComplete="off"
                  value={diastolic}
                  onChange={(e) => setDiastolic(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  placeholder="VD: 85"
                  className={inputClass}
                />
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="vital-glucose"
                className="mb-1 block text-xs font-semibold text-ink"
              >
                Đường huyết (mmol/L)
              </label>
              <input
                id="vital-glucose"
                inputMode="decimal"
                autoComplete="off"
                value={glucose}
                onChange={(e) =>
                  setGlucose(e.target.value.replace(/[^0-9.,]/g, "").slice(0, 5))
                }
                placeholder="VD: 6,5"
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label
              htmlFor="vital-note"
              className="mb-1 block text-xs font-semibold text-ink"
            >
              Ghi chú (không bắt buộc)
            </label>
            <input
              id="vital-note"
              value={note}
              maxLength={120}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: đo lúc sáng, trước khi ăn"
              className={inputClass}
            />
          </div>

          {error ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md border border-[#fecaca] bg-critical-bg px-3 py-2 text-xs font-medium text-critical-fg"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={saving}
            className={`flex w-full items-center justify-center gap-2 rounded-md bg-primary font-bold text-white transition-colors hover:bg-primary-hover disabled:opacity-60 ${
              largeText ? "py-4 text-lg" : "py-3 text-sm"
            }`}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : null}
            Lưu chỉ số
          </button>
        </form>

        <div className="space-y-3 lg:col-span-7">
          {justSaved ? (
            <div
              role="status"
              className={`rounded-lg border px-4 py-3 ${LEVEL_PANEL[justSaved.level]}`}
            >
              <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
                {vitalKindLabel(justSaved.kind)}: {formatVitalValue(justSaved)}
                <span className={`badge ${VITAL_LEVEL_BADGE_CLASS[justSaved.level]}`}>
                  {VITAL_LEVEL_LABEL_VI[justSaved.level]}
                </span>
              </p>
              <p className={`mt-1 leading-relaxed ${largeText ? "text-base" : "text-xs"}`}>
                {justSaved.message}
              </p>
              {justSaved.source === "local" ? (
                <p className="mt-1 text-[11px] font-medium">
                  Chưa kết nối được phòng khám nên số đo được lưu tạm trên máy
                  này.
                </p>
              ) : null}
            </div>
          ) : null}

          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
              Các lần đo gần đây
            </p>
            {allVitals.length === 0 ? (
              <p className="rounded-md border border-dashed border-border bg-bg-subtle px-4 py-6 text-center text-xs text-ink-muted">
                Chưa có số đo nào. Hãy ghi số đo đầu tiên của bạn.
              </p>
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
                {allVitals.slice(0, 6).map((v) => (
                  <li
                    key={v.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className={`font-bold text-ink ${largeText ? "text-base" : "text-sm"}`}>
                        <span className="mr-1.5 font-medium text-ink-muted">
                          {vitalKindLabel(v.kind)}
                        </span>
                        <span className="stat-num">{formatVitalValue(v)}</span>
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {formatDateTimeVi(v.measured_at)}
                        {v.source === "local" ? " · lưu tạm trên máy" : ""}
                        {v.note ? ` · ${v.note}` : ""}
                      </p>
                    </div>
                    <span className={`badge ${VITAL_LEVEL_BADGE_CLASS[v.level]}`}>
                      {VITAL_LEVEL_LABEL_VI[v.level]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
