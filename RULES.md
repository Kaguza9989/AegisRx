# AegisRx — Quy tắc Phát triển (RULES)

Mọi người (và mọi AI agent) viết code cho AegisRx **bắt buộc** tuân thủ tài liệu này. Khi mâu thuẫn, RULES.md > PRD.md > thói quen cá nhân.

## 1. Nguyên tắc vàng
1. **An toàn xác định**: quyết định lâm sàng (tương tác, quá liều, dị ứng, trùng hoạt chất) chỉ do code TypeScript thuần xác định. AI **không bao giờ** được thay đổi `safety_status`.
2. **Kho nguyên tử**: không tự `UPDATE inventory_batches` từ ứng dụng. Chỉ dùng RPC `dispense_prescription_fefo` và `atomic_deduct_batch_unit`.
3. **Mọi hành động nghiệp vụ ghi audit**: gọi `appendAuditLog()` từ `src/lib/security/crypto.ts`.
4. **100% tiếng Việt** trên giao diện, thông báo lỗi, metadata. Tên biến/hàm trong code dùng tiếng Anh.
5. **Light theme duy nhất**: không thêm `dark:` variant, không dùng `prefers-color-scheme: dark`.
6. **Không camera/video**: không dùng `getUserMedia`, thẻ `<video>`, hay thư viện quét ảnh.

## 2. Schema — không bịa tên cột
- Chỉ dùng đúng các bảng/cột đã liệt kê trong `src/lib/types.ts`. Cần cột mới → cập nhật migration + types **trước**.
- Enum hợp lệ:
  - `meal_timing`: `BEFORE_MEAL` | `AFTER_MEAL` | `ANYTIME`
  - `severity`: `SEVERE` | `MODERATE` | `MILD`
  - `status`: `DRAFT` | `DISPENSED` | `CANCELLED`
  - `safety_status`: `SAFE` | `WARNING` | `CRITICAL_OVERRIDE`
- Mọi truy vấn phải lọc theo `clinic_id` của người dùng hiện tại (kể cả khi đã có RLS).

## 3. Bảo mật
- `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY` **chỉ** dùng trong file có `import 'server-only'`.
- Biến `NEXT_PUBLIC_*` là công khai — không chứa bí mật.
- **Không bao giờ** gửi `api_keys.key_hash` hoặc `prescriptions.doctor_pass_pin_hash` ra client. Dùng type `ApiKey`, `Prescription` và hằng `API_KEY_PUBLIC_COLUMNS`, `PRESCRIPTION_PUBLIC_COLUMNS` (các type `*Row` chỉ dùng phía server).
- API key thô (`agx_live_…`) chỉ hiển thị **một lần** khi tạo; DB chỉ lưu `key_prefix` + `key_hash`.
- PIN Doctor Pass: 4 chữ số, lưu SHA-256, hết hạn 15 phút, hết hạn thì xóa hash.
- `.env*` luôn nằm trong `.gitignore`; kiểm tra `git status` trước mỗi commit.
- Validate mọi input từ client bằng **Zod** ở server (Server Action / Route Handler).

## 4. Next.js 16 & Supabase
- Đọc `node_modules/next/dist/docs/` trước khi dùng API lạ; `cookies()`, `headers()`, `params`, `searchParams` đều **async** → luôn `await`.
- Supabase client:
  - Trình duyệt: `@/lib/supabase/client` → `createClient()`
  - Server Component / Server Action / Route Handler: `@/lib/supabase/server` → `await createClient()`
  - Tác vụ đặc quyền (audit, public share page, API key): `@/lib/supabase/admin` → `createAdminClient()`
- Ưu tiên Server Components; chỉ thêm `'use client'` khi cần tương tác.
- Dùng alias `@/*` thay cho đường dẫn tương đối dài.

## 5. Gemini
- Chỉ gọi từ server, model lấy từ `process.env.GEMINI_MODEL`.
- Đầu ra **phải** qua `zod.safeParse`; thất bại → fallback tĩnh. Đặt timeout, không chặn luồng chính.
- Không gửi họ tên/SĐT bệnh nhân lên Gemini (ẩn danh hóa).

## 6. Giao diện — Enterprise Medical Light Theme
| Token | Giá trị |
| --- | --- |
| Nền chính / phụ | `#FFFFFF` / `#F8FAFC` |
| Nhấn | `#E0F2FE` |
| Màu chính / hover | `#0284C7` / `#0369A1` |
| Viền | `#E2E8F0` / `#BAE6FD` |
| Chữ chính / phụ | `#0F172A` / `#475569` |
| CRITICAL | nền `#FEE2E2` · chữ `#B91C1C` |
| WARNING | nền `#FFEDD5` · chữ `#C2410C` |
| MILD | nền `#FEF9C3` · chữ `#A16207` |
| SAFE | nền `#DCFCE7` · chữ `#15803D` |

- Dùng class Tailwind sinh từ token (`bg-primary`, `text-ink-muted`, `bg-critical-bg`…), không hard-code màu lạ.
- Font: `Inter` cho văn bản, `JetBrains Mono` cho mã đơn, số lô, hash, số tiền.
- Định dạng: tiền `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })`, ngày `dd/MM/yyyy`.

## 7. Chất lượng & Git
- `npx tsc --noEmit` và `npm run lint` phải sạch trước khi commit.
- Không dùng `any` nếu không có lý do ghi chú rõ.
- Commit theo Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`…).
- Nhánh chính: `main`. Không commit `.env.local`, khóa, dữ liệu bệnh nhân thật.
