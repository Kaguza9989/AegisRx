"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

const FAQ_ITEMS = [
  {
    id: "setup",
    question:
      "Phòng khám nhỏ có cần cài đặt phần mềm phức tạp hay mua máy chủ riêng không?",
    answer:
      "Không. AegisRx chạy trực tiếp trên trình duyệt máy tính và điện thoại. Sau khi đăng ký tài khoản, hệ thống tự tạo sẵn dữ liệu phòng khám mẫu và danh mục thuốc phổ biến để bạn dùng thử ngay.",
  },
  {
    id: "safety",
    question:
      "Kiểm tra dị ứng, trùng hoạt chất và thuốc kỵ nhau có bị AI đoán sai không?",
    answer:
      "Không. Toàn bộ phép kiểm tra dị ứng, cộng dồn liều theo cân nặng/tuổi và đối chiếu thuốc kỵ nhau chạy bằng bảng quy tắc y khoa cố định, cho kết quả chính xác lặp lại. Trí tuệ nhân tạo chỉ hỗ trợ đọc chữ từ ảnh vỏ thuốc và gợi ý đơn nháp để bác sĩ duyệt lại.",
  },
  {
    id: "inventory",
    question:
      "Hệ thống xử lý lô thuốc sắp hết hạn và lô đã quá hạn như thế nào?",
    answer:
      "Khi xuất đơn, kho tự động lấy từ lô còn hạn gần ngày nhất trước (ưu tiên lô sắp hết hạn). Mọi lô đã quá ngày dùng đều bị khóa cứng, không thể xuất cho bệnh nhân và được hiển thị rõ ngay đầu trang Tổng quan.",
  },
  {
    id: "elderly",
    question:
      "Người lớn tuổi mắt kém có tự xem Sổ thuốc trên điện thoại được không?",
    answer:
      "Có. Sổ thuốc chia rõ 3 buổi Sáng – Trưa – Tối, có nút bật chế độ chữ to, nút nghe đọc hướng dẫn bằng giọng nói tiếng Việt và nút bấm “Đã uống” cỡ lớn để người thân ở xa theo dõi đồng bộ.",
  },
  {
    id: "doctor-pass",
    question:
      "Khi người bệnh đi khám ở cơ sở khác, làm sao bác sĩ mới biết họ đang uống thuốc gì?",
    answer:
      "Trên Sổ thuốc có mục tạo Mã xem đơn tạm gồm 4 chữ số tự động hết hạn sau 15 phút. Người bệnh chỉ cần đưa mã này để bác sĩ tuyến khác mở xem đầy đủ toa thuốc đang dùng khi cần cấp cứu hoặc hội chẩn.",
  },
] as const;

export function FaqSection() {
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0].id);

  return (
    <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-white shadow-[var(--shadow-card)]">
      {FAQ_ITEMS.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id}>
            <button
              type="button"
              id={`faq-btn-${item.id}`}
              aria-expanded={isOpen}
              aria-controls={`faq-panel-${item.id}`}
              onClick={() => setOpenId(isOpen ? "" : item.id)}
              className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-ink transition-colors hover:bg-surface-highlight/60 sm:px-6 sm:text-base"
            >
              <span>{item.question}</span>
              <ChevronDown
                className={`h-5 w-5 shrink-0 text-ink-muted transition-transform duration-150 ${
                  isOpen ? "rotate-180 text-primary-accessible" : ""
                }`}
                aria-hidden
              />
            </button>

            {isOpen ? (
              <div
                id={`faq-panel-${item.id}`}
                role="region"
                aria-labelledby={`faq-btn-${item.id}`}
                className="border-t border-border bg-bg-subtle px-5 py-4 text-sm leading-6 text-ink-muted sm:px-6"
              >
                {item.answer}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
