"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Clock,
  FilePlus2,
  Lock,
  ShieldAlert,
  Smartphone,
  Volume2,
} from "lucide-react";

type TabId = "prescribe" | "inventory" | "pillbox";

const SHOWCASE_TABS: Array<{
  id: TabId;
  label: string;
  urlPath: string;
  caption: string;
  icon: typeof FilePlus2;
}> = [
  {
    id: "prescribe",
    label: "1. Kê đơn & Kiểm tra an toàn",
    urlPath: "aegisrx-theta.vercel.app/dashboard/prescribe",
    caption:
      "Cảnh báo ngay dị ứng hoạt chất, cộng dồn liều giữa nhiều thuốc và tự xếp giờ uống tách cữ.",
    icon: FilePlus2,
  },
  {
    id: "inventory",
    label: "2. Kho lô–hạn dùng",
    urlPath: "aegisrx-theta.vercel.app/dashboard/inventory",
    caption:
      "Tự động xuất lô còn hạn gần nhất trước khi kê đơn và khóa cứng mọi lô đã quá ngày sử dụng.",
    icon: Boxes,
  },
  {
    id: "pillbox",
    label: "3. Sổ thuốc người bệnh",
    urlPath: "aegisrx-theta.vercel.app/p/so-thuoc-so",
    caption:
      "Giao diện chữ to dễ đọc cho người lớn tuổi, có đọc giọng nói tiếng Việt và đánh dấu đã uống.",
    icon: Smartphone,
  },
];

export function ProductShowcase() {
  const [activeTab, setActiveTab] = useState<TabId>("prescribe");
  const current =
    SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0];

  return (
    <div className="space-y-6">
      {/* Thanh chuyển màn hình sản phẩm */}
      <div
        role="tablist"
        aria-label="Chọn màn hình sản phẩm AegisRx"
        className="grid gap-2.5 sm:grid-cols-3"
      >
        {SHOWCASE_TABS.map((tab) => {
          const Icon = tab.icon;
          const selected = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                selected
                  ? "border-primary-accessible bg-primary-accessible font-semibold text-white shadow-sm"
                  : "border-border-strong bg-white font-medium text-ink hover:border-primary-accessible/50 hover:bg-surface-highlight"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Khung mô phỏng màn hình thực tế */}
      <div
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
        className="card overflow-hidden border-border-strong bg-white"
      >
        {/* Thanh địa chỉ giả lập */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-bg-subtle px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-border-strong" aria-hidden />
            <span className="h-2.5 w-2.5 rounded-full bg-border-strong" aria-hidden />
            <span className="h-2.5 w-2.5 rounded-full bg-border-strong" aria-hidden />
            <span className="ml-2 rounded-md border border-border bg-white px-3 py-1 font-mono text-xs text-ink-muted">
              {current.urlPath}
            </span>
          </div>
          <p className="text-xs font-medium text-ink-muted">{current.caption}</p>
        </div>

        <div className="p-5 sm:p-6">
          {activeTab === "prescribe" ? (
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-bg-subtle p-3.5">
                  <div>
                    <p className="text-xs font-medium text-ink-muted">
                      Bệnh nhân đang chọn
                    </p>
                    <p className="text-sm font-bold text-ink">
                      Ông Nguyễn Văn Hòa (68 tuổi · 58 kg)
                    </p>
                  </div>
                  <span className="badge badge-critical">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
                    <span>Dị ứng: Amoxicillin</span>
                  </span>
                </div>

                <div className="rounded-xl border border-border p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                    Danh sách thuốc đang kê
                  </p>
                  <div className="mt-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#fecaca] bg-critical-bg p-3">
                      <div>
                        <p className="text-sm font-bold text-ink">
                          Amoxicillin 500mg (Viên nang)
                        </p>
                        <p className="text-xs text-critical-fg">
                          Trùng với tiền sử dị ứng Amoxicillin của bệnh nhân
                        </p>
                      </div>
                      <span className="badge badge-critical">
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
                        <span>Đã chặn xuất đơn</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-white p-3">
                      <div>
                        <p className="text-sm font-bold text-ink">
                          Paracetamol 500mg · Sáng 1 · Tối 1
                        </p>
                        <p className="text-xs text-ink-muted">
                          Xuất ưu tiên từ lô <span className="font-mono font-semibold text-ink">PCM-04</span>
                        </p>
                      </div>
                      <span className="badge badge-safe">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                        <span>An toàn</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-border-accent bg-surface-highlight p-4 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-ink">
                    Kiểm tra an toàn tức thì
                  </p>
                  <span className="badge badge-warning">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                    <span>Cần chỉnh đơn</span>
                  </span>
                </div>

                <div className="rounded-lg border border-border bg-white p-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-ink">Tổng liều Paracetamol / ngày</span>
                    <span className="stat-num text-primary-accessible">
                      1.000 / 3.000 mg
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-accent">
                    <div className="h-full w-1/3 rounded-full bg-primary-accessible" />
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-white p-3 text-xs leading-5 text-ink-muted">
                  <p className="font-bold text-ink">
                    Lịch uống gợi ý cho Paracetamol 500mg:
                  </p>
                  <p className="mt-1">
                    07:30 Sau ăn sáng (1 viên) · 19:30 Sau ăn tối (1 viên) · Cách nhau tối thiểu 4–6 tiếng
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {activeTab === "inventory" ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-muted">
                      Lô đã quá hạn
                    </span>
                    <span className="badge badge-critical">
                      <Lock className="h-3.5 w-3.5" aria-hidden />
                      <span>Đã khóa</span>
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-sm font-bold text-ink">
                    AMX-2026-01
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Tồn 40 viên · Tự động bỏ qua khi kê đơn
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-muted">
                      Lô sắp hết hạn (12 ngày)
                    </span>
                    <span className="badge badge-warning">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                      <span>Xuất trước</span>
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-sm font-bold text-ink">
                    PCM-2026-04
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Tồn 120 viên · Được chọn đầu tiên
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-muted">
                      Lô hạn dài (12 tháng)
                    </span>
                    <span className="badge badge-safe">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      <span>Sẵn sàng</span>
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-sm font-bold text-ink">
                    VIT-2027-09
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Tồn 300 viên · Dự trữ bổ sung
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {activeTab === "pillbox" ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-border-accent bg-surface-highlight p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-ink">
                    Sổ thuốc hôm nay · Cữ Sáng (07:30)
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-primary-accessible">
                    <Volume2 className="h-3.5 w-3.5" aria-hidden />
                    <span>Nghe đọc</span>
                  </span>
                </div>
                <p className="mt-2 text-sm text-ink">
                  1 viên Amlodipine 5mg — <strong>Uống sau ăn sáng</strong>
                </p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="badge badge-safe">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                    <span>Đã uống lúc 07:38</span>
                  </span>
                  <span className="text-xs font-semibold text-ink-muted">
                    Đều đặn tuần này: 92%
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-ink">
                    Mã xem đơn tạm (15 phút)
                  </p>
                  <span className="badge border-border-accent bg-surface-highlight text-primary-accessible">
                    <Clock className="h-3.5 w-3.5" aria-hidden />
                    <span>Tự hủy sau 15 phút</span>
                  </span>
                </div>
                <p className="mt-2 text-xs leading-5 text-ink-muted">
                  Khi tái khám hoặc cấp cứu ở bệnh viện khác, người bệnh đọc mã
                  4 số để bác sĩ xem nhanh danh sách thuốc đang dùng mà không lộ
                  thông tin lâu dài.
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
