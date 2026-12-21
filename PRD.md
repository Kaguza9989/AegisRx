# AegisRx — Tài liệu Yêu cầu Sản phẩm (PRD)

> **AegisRx** — Nền tảng Kê đơn An toàn & Quản trị Kho Dược FEFO cho phòng khám / nhà thuốc tại Việt Nam.
> Phân loại: HealthTech ERP · Ngôn ngữ giao diện: **100% tiếng Việt** · Giao diện: **Enterprise Medical Light Theme** (không có dark theme).

---

## 1. Tầm nhìn & Mục tiêu

| Mục tiêu | Chỉ số đo lường |
| --- | --- |
| Kê đơn an toàn **100% xác định** (deterministic) — không phụ thuộc AI để ra quyết định lâm sàng | 0 đơn DISPENSED có tương tác SEVERE mà không có `override_reason` |
| Xuất kho **FEFO nguyên tử** — lô hết hạn trước xuất trước, không âm kho, không race condition | 0 lô có `quantity_remaining < 0`; mọi lần xuất đi qua RPC |
| Minh bạch, chống chối bỏ | 100% hành động nghiệp vụ được ghi `audit_logs` với chuỗi băm SHA-256 liên tục |
| Trải nghiệm bệnh nhân số | Bệnh nhân xem Sổ Thuốc Số, quét VietQR thanh toán, in PDF |
| Liên thông | Xuất đơn thuốc chuẩn **HL7 FHIR R4** |

## 2. Người dùng

1. **Chủ phòng khám / Dược sĩ trưởng** (`clinics.owner_id`): quản lý danh mục thuốc, kho, API key, cấu hình ngân hàng VietQR.
2. **Bác sĩ / Dược sĩ kê đơn**: tạo bệnh nhân, kê đơn, xem cảnh báo an toàn, xuất thuốc.
3. **Bệnh nhân**: xem Sổ Thuốc Số qua link `/p/[shareToken]` (không cần đăng nhập).
4. **Bác sĩ tuyến khác** (tái khám/cấp cứu): xem đơn qua Doctor Pass `/doctor-pass/[shareToken]` bằng PIN 4 số.
5. **Hệ thống bên ngoài**: gọi API bằng API key `agx_live_…` để lấy FHIR R4.

## 3. Phạm vi chức năng

### 3.1 Danh mục dược (`active_ingredients`, `drugs`, `drug_ingredients`, `ingredient_interactions`)
- Hoạt chất có `max_daily_mg` và/hoặc `max_daily_mg_per_kg`, `category`, `warning_note`.
- Thuốc thuộc phòng khám (`clinic_id`) hoặc dùng chung (`is_global = true`); có `meal_timing` (`BEFORE_MEAL` | `AFTER_MEAL` | `ANYTIME`), `default_doses_per_day`, `unit_price`.
- Bảng tương tác hoạt chất: `severity` (`SEVERE` | `MODERATE` | `MILD`), `min_separation_hours`, `mechanism`, `clinical_advice`.

### 3.2 Kê đơn An toàn 100% xác định (Safety Engine)
Engine thuần TypeScript, chạy phía server, **không dùng AI**, cùng đầu vào → cùng kết quả:
1. **Tương tác thuốc**: quét mọi cặp hoạt chất trong đơn với `ingredient_interactions` (so khớp hai chiều a↔b).
2. **Quá liều ngày**: tổng mg/ngày của từng hoạt chất = Σ(`amount_mg` × `dose_units_per_take` × `doses_per_day`) so với `max_daily_mg` và `max_daily_mg_per_kg × patients.weight_kg`.
3. **Trùng hoạt chất**: cùng hoạt chất xuất hiện ở ≥ 2 thuốc.
4. **Dị ứng**: so `patients.allergies` (string[]) với mã/tên hoạt chất.
5. Kết quả lưu `prescriptions.safety_report` (jsonb) và `safety_status`:
   - `SAFE`: không có cảnh báo.
   - `WARNING`: chỉ có MODERATE/MILD.
   - `CRITICAL_OVERRIDE`: có SEVERE/quá liều/dị ứng → **bắt buộc** nhập `override_reason` mới được xuất thuốc.
6. **Lịch uống thuốc** (`schedule_plan`): xếp giờ theo `meal_timing`, `doses_per_day` và tôn trọng `min_separation_hours` giữa các cặp tương tác.

### 3.3 Kho Lô-Date FEFO nguyên tử (`inventory_batches`)
- Nhập lô: `batch_number`, `expiry_date`, `quantity_initial`, `quantity_remaining`, `cost_price`.
- Xuất đơn **chỉ qua RPC** `dispense_prescription_fefo(p_prescription_id, p_clinic_id)`: khóa hàng, chọn lô còn hạn có `expiry_date` sớm nhất, trừ kho, ghi `prescription_items.allocated_batches`, đặt `status = 'DISPENSED'`, `dispensed_at`.
- Xuất lẻ: `atomic_deduct_batch_unit(p_batch_id, p_clinic_id, p_qty)`.
- Cảnh báo lô sắp hết hạn (≤ 90 ngày), tồn thấp; biểu đồ tồn kho bằng `recharts`.

### 3.4 Sổ Thuốc Số `/p/[shareToken]`
- Trang công khai, tra cứu bằng `prescriptions.share_token` (token ngẫu nhiên, không đoán được).
- Hiển thị: phòng khám, bệnh nhân (ẩn bớt SĐT), danh sách thuốc, lịch uống, lời dặn (`counseling_note`), tổng tiền.
- **VietQR**: tạo ảnh QR từ `clinics.bank_bin`, `bank_account`, `bank_account_name`, `total_amount`, nội dung = `prescriptions.code`.
- **In PDF**: CSS `@media print` + `window.print()` (khổ A5/A4).
- Không bao giờ trả về `doctor_pass_pin_hash`, `override_reason` nội bộ hay dữ liệu phòng khám khác.

### 3.5 Doctor Pass `/doctor-pass/[shareToken]`
- Bác sĩ phòng khám tạo PIN 4 số → lưu `doctor_pass_pin_hash` (SHA-256) + `doctor_pass_expires_at = now() + 15 phút`.
- Người xem nhập PIN; so khớp hash phía server; hết hạn → **tự hủy** (xóa hash, từ chối truy cập).
- Hiển thị đầy đủ `safety_report`, chẩn đoán, lý do override cho bác sĩ.
- Giới hạn số lần nhập sai; mọi lần truy cập ghi audit log.

### 3.6 Xuất chuẩn HL7 FHIR R4
- Endpoint trả `Bundle` gồm `Patient`, `Organization`, `Medication`, `MedicationRequest` (dosageInstruction theo `doses_per_day`, `dose_units_per_take`, `days_supply`), `DetectedIssue` (từ safety_report).
- Xác thực bằng phiên đăng nhập hoặc header `Authorization: Bearer agx_live_…` (so `api_keys.key_hash`, cập nhật `last_used_at`).

### 3.7 Nhật ký băm SHA-256 (`audit_logs`)
- Mỗi bản ghi: `prev_hash` = `record_hash` mới nhất của phòng khám (hoặc `'GENESIS'`).
- `record_hash = sha256(prev_hash + '|' + JSON.stringify(payload) + '|' + timestamp)`.
- Trang kiểm tra tính toàn vẹn chuỗi (phát hiện bản ghi bị sửa/xóa).

### 3.8 Trợ lý UX Gemini
- Dùng `GEMINI_API_KEY`, `GEMINI_MODEL` (mặc định `gemini-2.5-flash`), gọi **chỉ phía server**.
- Vai trò: diễn giải cảnh báo dễ hiểu, gợi ý lời dặn bệnh nhân, tóm tắt — **không** quyết định an toàn.
- Đầu ra được kiểm định bằng **Zod**; lỗi/timeout/sai schema → **Fallback** văn bản tĩnh dựng từ dữ liệu engine xác định.

### 3.9 Chốt phạm vi Bản 1 (Scope Lock — v1)
**Trong phạm vi Bản 1:**
1. **Tra cứu thuốc**: khoảng 68 thuốc phổ biến tại Việt Nam (tên, hoạt chất, liều dùng khuyến cáo, chống chỉ định, tương tác, tác dụng phụ, nguồn tham chiếu, trạng thái dược sĩ kiểm tra lại); ô tìm kiếm theo tên biệt dược hoặc hoạt chất; trang chi tiết thuốc; nút mở ngay từ màn hình Kê đơn & Sổ thuốc.
2. **Nhắc uống thuốc & Theo dõi tuân thủ**: sự đồng ý nhận thông báo Web Push (hỗ trợ đa múi giờ IANA, hướng dẫn thêm vào màn hình chính trên iPhone/iPad iOS 16.4+), gửi nhắc đúng giờ, bấm **"Đã uống"** / ghi nhận **"Bỏ lỡ"**, tự động đổi/tắt lịch nhắc khi bác sĩ sửa hoặc hủy đơn, cô lập quyền xem đơn chặt chẽ, bác sĩ xem tỷ lệ tuân thủ & nhật ký từng cữ uống.
3. **Kênh Zalo OA**: ghi chú lộ trình **Bản sau** (cần đăng ký tài khoản doanh nghiệp Zalo OA).

**Ngoài phạm vi Bản 1 (để bản sau):**
- Lịch sử nhiều đơn của người bệnh (cổng tài khoản bệnh nhân).
- Hồ sơ gia đình.
- Bài tự kiểm tra sức khỏe.
- Dark theme. Đa ngôn ngữ (chỉ tiếng Việt).

## 4. Yêu cầu phi chức năng
- **Bảo mật**: RLS theo `clinic_id` trên mọi bảng; service role chỉ dùng trong `server-only`; không lộ hash ra client.
- **Hiệu năng**: kiểm tra an toàn < 300 ms cho đơn ≤ 15 thuốc.
- **Toàn vẹn**: mọi thao tác kho là giao dịch nguyên tử trong Postgres.
- **Khả dụng**: Gemini lỗi không chặn luồng kê đơn.
- **Tiếp cận**: tương phản AA, font Inter (hỗ trợ tiếng Việt), số liệu bằng JetBrains Mono.

## 5. Công nghệ
Next.js 16 (App Router, `src/`), React 19, TypeScript, Tailwind CSS v4, Supabase (`@supabase/supabase-js`, `@supabase/ssr`), Zod 4, lucide-react, recharts, Gemini API.

## 6. Lộ trình
| Bước | Nội dung |
| --- | --- |
| Ngày 1 – Bước 1 | Tài liệu, theme, Supabase clients, types, SHA-256 audit |
| Tiếp theo | Auth & phòng khám → Danh mục thuốc → Safety Engine → Kê đơn → FEFO → Sổ Thuốc Số + VietQR → Doctor Pass → FHIR → Gemini |
