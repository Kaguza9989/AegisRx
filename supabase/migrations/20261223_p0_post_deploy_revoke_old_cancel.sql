-- ============================================================================
-- AegisRx P0 Migration #2 (CHẠY SAU KHI DEPLOY CODE MỚI)
-- Thu hồi quyền EXECUTE của hàm hủy đơn cũ cancel_prescription_restore_stock
--
-- Tệp: supabase/migrations/20261223_p0_post_deploy_revoke_old_cancel.sql
--
-- CẢNH BÁO QUAN TRỌNG:
-- KHÔNG chạy file này trước khi:
--   1. Đã chạy thành công 20261223_p0_demo_and_atomic_tx.sql
--   2. Đã deploy code ứng dụng mới sử dụng cancel_prescription_restore_stock_v2
-- Nếu chạy sớm, bản đang chạy gọi hàm hủy cũ sẽ bị lỗi từ chối quyền.
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.cancel_prescription_restore_stock_v2(uuid, uuid, text, text, text)') IS NULL THEN
    RAISE EXCEPTION 'MIGRATION_ORDER_ERROR: Cần chạy migration tạo cancel_prescription_restore_stock_v2 và deploy code mới trước khi thu quyền hàm hủy cũ';
  END IF;

  IF to_regprocedure('public.cancel_prescription_restore_stock(uuid, uuid, text, text)') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.cancel_prescription_restore_stock(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated, service_role';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
