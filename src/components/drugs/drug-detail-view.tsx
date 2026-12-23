"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  FilePlus2,
  Info,
  Loader2,
  ShieldCheck,
} from "lucide-react";

import { resolveDrugVisual } from "@/lib/clinical/drug-visuals";
import { formatDateTimeVi, formatNumberVi, formatVnd } from "@/lib/format-vi";
import type { DrugDetailPayload, DrugReviewStatus } from "@/lib/types";

interface DrugDetailViewProps {
  drug: DrugDetailPayload;
  mode: "CLINIC" | "PUBLIC";
  defaultReviewerName?: string;
}

function mealInstruction(timing: DrugDetailPayload["meal_timing"]): string {
  if (timing === "BEFORE_MEAL") return "Uống trước bữa ăn 30 phút (lúc đói)";
  if (timing === "AFTER_MEAL") return "Uống ngay sau bữa ăn để giảm kích ứng";
  return "Không phụ thuộc bữa ăn — nên uống cố định giờ mỗi ngày";
}

export function DrugDetailView({
  drug: initialDrug,
  mode,
  defaultReviewerName = "DS.CKI Lê Thanh Thảo",
}: DrugDetailViewProps) {
  const [drug, setDrug] = useState(initialDrug);
  const [reviewerName, setReviewerName] = useState(defaultReviewerName);
  const [reviewNote, setReviewNote] = useState(initialDrug.review_note ?? "");
  const [savingReview, setSavingReview] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const listHref = mode === "CLINIC" ? "/dashboard/drugs" : "/drugs";

  const handleSubmitReview = async (nextStatus: DrugReviewStatus) => {
    if (reviewerName.trim().length < 2) {
      setReviewMsg({
        type: "err",
        text: "Vui lòng nhập họ tên dược sĩ / bác sĩ kiểm tra.",
      });
      return;
    }
    setSavingReview(true);
    setReviewMsg(null);
    try {
      const res = await fetch(
        `/api/drugs/${encodeURIComponent(drug.code)}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            review_status: nextStatus,
            reviewed_by: reviewerName.trim(),
            review_note: reviewNote.trim(),
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setReviewMsg({
          type: "err",
          text: data.error ?? "Không thể lưu trạng thái thẩm định.",
        });
      } else {
        setDrug((prev) => ({
          ...prev,
          review_status: nextStatus,
          reviewed_by: reviewerName.trim(),
          reviewed_at: data.review?.reviewed_at ?? new Date().toISOString(),
          review_note: reviewNote.trim() || null,
        }));
        setReviewMsg({
          type: "ok",
          text:
            nextStatus === "VERIFIED"
              ? "Đã xác nhận dược sĩ kiểm tra chuyên môn và ghi vào lịch sử đối soát."
              : "Đã chuyển sang trạng thái chờ dược sĩ kiểm tra lại.",
        });
      }
    } catch {
      setReviewMsg({
        type: "err",
        text: "Lỗi kết nối máy chủ khi lưu thẩm định.",
      });
    } finally {
      setSavingReview(false);
    }
  };

  const isVerified = drug.review_status === "VERIFIED";
  const visual = resolveDrugVisual(drug);

  return (
    <div className="space-y-6">
      {/* Thanh điều hướng */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={listHref}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-accessible hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Quay lại Tra cứu thuốc
        </Link>

        {mode === "CLINIC" ? (
          <Link
            href={`/dashboard/prescribe?drugCode=${encodeURIComponent(drug.code)}`}
            className="btn-primary text-sm"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden />
            Đưa vào đơn kê ngay
          </Link>
        ) : null}
      </div>

      {/* Thẻ thông tin chính */}
      <section className="card overflow-hidden">
        <div className="border-b border-border bg-surface-highlight px-6 py-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="w-full shrink-0 overflow-hidden rounded-xl border border-border-accent bg-bg sm:w-44">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={visual.imageSrc}
                  alt={`${drug.brand_name} — ${visual.imageAlt}`}
                  className="aspect-[16/11] w-full object-cover"
                />
                <p className="border-t border-border bg-bg px-2.5 py-1 text-center text-[11px] font-semibold text-primary-accessible">
                  {visual.variantLabel}
                </p>
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-border-accent bg-bg px-2.5 py-0.5 text-xs font-semibold text-primary-accessible">
                    {drug.therapeutic_group}
                  </span>
                  {isVerified ? (
                    <span className="badge badge-safe">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      Dược sĩ đã kiểm tra
                    </span>
                  ) : (
                    <span className="badge badge-warning">
                      <Clock className="h-3.5 w-3.5" aria-hidden />
                      Chờ dược sĩ kiểm tra lại
                    </span>
                  )}
                </div>

                <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-ink">
                  {drug.brand_name}
                </h1>
                <p className="mt-1 text-sm text-ink-muted">
                  Mã thuốc:{" "}
                  <strong className="font-mono text-ink">{drug.code}</strong> ·
                  Dạng bào chế: <strong className="text-ink">{drug.dosage_form ?? "Chuẩn"}</strong> ·
                  Đơn vị: <strong className="text-ink">{drug.unit}</strong>
                </p>
                <p className="mt-1.5 inline-block rounded-md border border-border bg-bg px-2.5 py-1 text-xs font-medium text-ink">
                  Lưu ý dạng thuốc: {visual.usageHint}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-border-accent bg-bg px-4 py-3 text-left md:text-right">
              <p className="text-[11px] font-semibold uppercase text-ink-muted">
                Giá tham khảo
              </p>
              <p className="stat-num font-mono text-xl font-bold text-primary-accessible">
                {formatVnd(drug.unit_price)}/{drug.unit}
              </p>
              {mode === "CLINIC" && drug.available_stock !== null ? (
                <p className="mt-0.5 text-xs text-ink-muted">
                  Tồn kho còn hạn:{" "}
                  <strong className="font-mono text-ink">
                    {formatNumberVi(drug.available_stock)} {drug.unit}
                  </strong>
                </p>
              ) : null}
            </div>
          </div>
        </div>

        {/* Thành phần hoạt chất & ngưỡng tối đa */}
        <div className="p-6 space-y-5">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
              1. Thành phần hoạt chất &amp; giới hạn liều tối đa
            </h2>
            <div className="mt-3 overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-bg-subtle text-xs font-semibold text-ink-muted">
                  <tr>
                    <th className="px-4 py-2.5">Hoạt chất</th>
                    <th className="px-4 py-2.5">Hàm lượng / {drug.unit}</th>
                    <th className="px-4 py-2.5">Tối đa / ngày</th>
                    <th className="px-4 py-2.5">Lưu ý an toàn</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {drug.ingredients.map((ing) => (
                    <tr key={ing.ingredient_id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">{ing.name}</p>
                        <p className="font-mono text-[11px] text-ink-muted">
                          {ing.code} · {ing.category ?? "Dược chất"}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-ink">
                        {ing.amount_mg} mg
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-ink">
                        {ing.max_daily_mg !== null
                          ? `${formatNumberVi(ing.max_daily_mg)} mg/ngày`
                          : "Theo chỉ định"}
                        {ing.max_daily_mg_per_kg !== null ? (
                          <span className="block text-ink-muted">
                            ({ing.max_daily_mg_per_kg} mg/kg/ngày)
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted">
                        {ing.warning_note ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Chỉ định & Liều dùng */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border bg-bg-subtle/60 p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                <Info className="h-4 w-4 text-primary-accessible" aria-hidden />
                2. Chỉ định thường gặp
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink">
                {drug.indications ?? "Sử dụng theo chỉ định của bác sĩ."}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-bg-subtle/60 p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                <Clock className="h-4 w-4 text-primary-accessible" aria-hidden />
                3. Liều dùng &amp; thời điểm uống
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink">
                {drug.dosage_guide ?? "Dùng theo hướng dẫn trực tiếp trên đơn thuốc."}
              </p>
              <p className="mt-2 rounded bg-surface-highlight px-2.5 py-1.5 text-xs font-semibold text-primary-accessible border border-border-accent">
                Thời điểm khuyến nghị: {mealInstruction(drug.meal_timing)} · Mặc định{" "}
                {drug.default_doses_per_day} lần/ngày
              </p>
            </div>
          </div>

          {/* Chống chỉ định & Tác dụng phụ */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-[#fecaca] bg-critical-bg/50 p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-critical-fg">
                <AlertOctagon className="h-4 w-4" aria-hidden />
                4. Chống chỉ định
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink">
                {drug.contraindications ??
                  "Chống chỉ định ở người quá mẫn với bất kỳ thành phần nào của thuốc."}
              </p>
            </div>

            <div className="rounded-lg border border-[#fde68a] bg-warning-bg/60 p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-warning-fg">
                <AlertTriangle className="h-4 w-4" aria-hidden />
                5. Tác dụng không mong muốn cần theo dõi
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink">
                {drug.side_effects ??
                  "Ngừng thuốc và báo ngay cho bác sĩ nếu có phát ban, khó thở hoặc triệu chứng bất thường."}
              </p>
            </div>
          </div>

          {/* Tương tác thuốc */}
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-ink">
              6. Tương tác thuốc đã ghi nhận ({drug.interactions.length})
            </h2>
            {drug.interactions.length === 0 ? (
              <p className="mt-2 rounded-lg border border-[#bbf7d0] bg-safe-bg/60 px-4 py-3 text-sm text-safe-fg">
                Chưa có tương tác nghiêm trọng nào được ghi nhận trong bộ quy tắc hiện tại. Vẫn nên hỏi bác sĩ khi dùng phối hợp nhiều thuốc.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {drug.interactions.map((inter) => (
                  <div
                    key={`${inter.id}-${inter.other_ingredient_id}`}
                    className={`rounded-lg border p-4 ${
                      inter.severity === "SEVERE"
                        ? "border-[#fecaca] bg-critical-bg/45"
                        : inter.severity === "MODERATE"
                          ? "border-[#fde68a] bg-warning-bg/45"
                          : "border-border bg-bg-subtle"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-ink">
                        Tương tác với: {inter.other_ingredient_name}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`badge ${
                            inter.severity === "SEVERE"
                              ? "badge-critical"
                              : inter.severity === "MODERATE"
                                ? "badge-warning"
                                : "badge-mild"
                          }`}
                        >
                          {inter.severity === "SEVERE"
                            ? "Nghiêm trọng"
                            : inter.severity === "MODERATE"
                              ? "Trung bình"
                              : "Nhẹ"}
                        </span>
                        {inter.min_separation_hours ? (
                          <span className="badge border-border-accent bg-bg text-primary-accessible">
                            Uống cách ≥ {inter.min_separation_hours} giờ
                          </span>
                        ) : null}
                      </div>
                    </div>
                    {inter.mechanism ? (
                      <p className="mt-1.5 text-xs text-ink">
                        <strong>Cơ chế:</strong> {inter.mechanism}
                      </p>
                    ) : null}
                    {inter.clinical_advice ? (
                      <p className="mt-1 text-xs font-medium text-ink">
                        <strong>Khuyến cáo:</strong> {inter.clinical_advice}
                      </p>
                    ) : null}
                    {inter.related_brand_names.length > 0 ? (
                      <p className="mt-1 text-[11px] text-ink-muted">
                        Ví dụ thuốc có chứa hoạt chất này:{" "}
                        {inter.related_brand_names.join(", ")}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Nguồn tham chiếu & Thẩm định của dược sĩ */}
          <div className="grid gap-4 border-t border-border pt-5 md:grid-cols-2">
            <div className="rounded-lg border border-border bg-bg-subtle p-4">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                <BookOpen className="h-4 w-4 text-primary-accessible" aria-hidden />
                Nguồn tham chiếu y khoa
              </p>
              <p className="mt-1.5 text-sm font-medium text-ink">
                {drug.reference_source ??
                  "Dược thư Quốc gia Việt Nam — Bộ Y tế"}
              </p>
              <p className="mt-2 text-xs text-ink-muted">
                Thông tin chỉ mang tính tra cứu hỗ trợ, không thay thế chỉ định
                khám và kê đơn trực tiếp của bác sĩ.
              </p>
            </div>

            <div className="rounded-lg border border-border-accent bg-surface-highlight/60 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-primary-accessible">
                  <ShieldCheck className="h-4 w-4" aria-hidden />
                  Trạng thái dược sĩ kiểm tra
                </p>
                <span
                  className={`badge ${
                    isVerified ? "badge-safe" : "badge-warning"
                  }`}
                >
                  {isVerified ? "Đã kiểm tra" : "Chờ kiểm tra lại"}
                </span>
              </div>

              <div className="text-xs text-ink space-y-0.5">
                <p>
                  Người duyệt:{" "}
                  <strong>{drug.reviewed_by ?? "Chưa phân công"}</strong>
                </p>
                {drug.reviewed_at ? (
                  <p className="text-ink-muted">
                    Thời điểm duyệt: {formatDateTimeVi(drug.reviewed_at)}
                  </p>
                ) : null}
                {drug.review_note ? (
                  <p className="text-ink-muted">
                    Ghi chú: {drug.review_note}
                  </p>
                ) : null}
              </div>

              {mode === "CLINIC" ? (
                <div className="space-y-2 border-t border-border-accent/60 pt-3">
                  <input
                    type="text"
                    value={reviewerName}
                    onChange={(e) => setReviewerName(e.target.value)}
                    placeholder="Họ tên dược sĩ / bác sĩ kiểm tra"
                    className="w-full rounded-md border border-border bg-bg px-3 py-1.5 text-xs text-ink"
                  />
                  <textarea
                    rows={2}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="Ghi chú kiểm tra / hiệu đính liều dùng (tùy chọn)..."
                    className="w-full rounded-md border border-border bg-bg px-3 py-1.5 text-xs text-ink"
                  />

                  {reviewMsg ? (
                    <p
                      className={`text-xs font-semibold ${
                        reviewMsg.type === "ok"
                          ? "text-safe-fg"
                          : "text-critical-fg"
                      }`}
                    >
                      {reviewMsg.text}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={savingReview}
                      onClick={() => handleSubmitReview("VERIFIED")}
                      className="btn-primary min-h-[34px] px-3 py-1 text-xs"
                    >
                      {savingReview ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      )}
                      Xác nhận đã kiểm tra
                    </button>
                    <button
                      type="button"
                      disabled={savingReview}
                      onClick={() => handleSubmitReview("PENDING_REVIEW")}
                      className="btn-outline min-h-[34px] px-3 py-1 text-xs"
                    >
                      Yêu cầu kiểm tra lại
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
