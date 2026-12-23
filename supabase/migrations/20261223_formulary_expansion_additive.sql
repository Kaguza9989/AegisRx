-- ============================================================================
-- AegisRx: Mở rộng danh mục thuốc cơ sở tuyến phòng khám nhỏ (CHỈ THÊM MỚI)
-- File: supabase/migrations/20261223_formulary_expansion_additive.sql
-- Trạng thái: CHƯA CHẠY TRÊN SUPABASE — CHỜ DUYỆT
-- Nguồn tham chiếu: Dược thư Quốc gia Việt Nam — Bộ Y tế (Ấn bản lần 3, 2022)
--
-- CAM KẾT AN TOÀN:
--   * CHỈ dùng INSERT ... SELECT ... WHERE NOT EXISTS / ON CONFLICT DO NOTHING.
--   * KHÔNG có ALTER TABLE, UPDATE, DELETE, DROP, TRUNCATE.
--   * Khớp 100% cột hiện có trên Supabase production (không tham chiếu cột mở rộng).
--   * Mọi active_ingredients.max_daily_mg, category, warning_note đều NOT NULL.
--   * Mọi ingredient_interactions.min_separation_hours đều NOT NULL (0 nếu không tách giờ).
--   * Kiểm tra trùng cặp tương tác HAI CHIỀU (a,b) và (b,a).
--   * Chạy lại nhiều lần vẫn idempotent (không sinh bản ghi trùng).
--   * Số lượng thêm mới: 61 hoạt chất, 61 thuốc, 25 cặp tương tác.
-- ============================================================================

BEGIN;

-- 1. Thêm 61 hoạt chất đường uống mới (active_ingredients)
INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'NAPROXEN', 'Naproxen', 1250, NULL, 'Giảm đau - Hạ sốt - Kháng viêm', 'Trẻ em tối đa 1.000 mg/ngày. Chống chỉ định loét dạ dày tiến triển, suy gan/thận nặng (ClCr < 30), 3 tháng cuối thai kỳ, hen do aspirin/NSAID, đau sau CABG. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('NAPROXEN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'TRAMADOL', 'Tramadol HCl', 400, NULL, 'Giảm đau trung ương (opioid yếu)', 'Người > 75 tuổi hoặc suy gan/thận nặng giảm trần (< 300 mg/ngày). Chống chỉ định ngộ độc rượu/thuốc ức chế TKTW, suy hô hấp nặng, động kinh chưa kiểm soát, đang dùng IMAO, trẻ < 12 tuổi. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('TRAMADOL'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'ETORICOXIB', 'Etoricoxib', 120, NULL, 'Kháng viêm chọn lọc COX-2', 'Thoái hóa khớp tối đa 60 mg, VKDT 90 mg, gout cấp 120 mg (tối đa 8 ngày). Chống chỉ định loét tiêu hóa, suy gan/thận nặng (ClCr < 30), suy tim NYHA II-IV, THA chưa kiểm soát (>140/90), bệnh mạch vành/mạch máu não, trẻ < 16 tuổi, thai kỳ và cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('ETORICOXIB'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'PIROXICAM', 'Piroxicam', 20, NULL, 'Kháng viêm NSAID (oxicam)', 'Chống chỉ định tiền sử loét/xuất huyết/thủng dạ dày-tá tràng, viêm loét đại tràng/Crohn, hen/mày đay do NSAID, xơ gan, suy tim/gan/thận nặng (ClCr < 30), thai kỳ và cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('PIROXICAM'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'TOLPERISONE', 'Tolperisone HCl', 300, NULL, 'Giãn cơ vân', 'Chống chỉ định nhược cơ nặng, quá mẫn tolperisone/eperisone, 3 tháng đầu thai kỳ và phụ nữ cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('TOLPERISONE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'METHOCARBAMOL', 'Methocarbamol', 6000, NULL, 'Giãn cơ vân', 'Liều duy trì tối đa 6 g/ngày (khởi đầu cấp có thể tới 8 g/ngày). Chống chỉ định hôn mê/tiền hôn mê, tổn thương não, nhược cơ, tiền sử động kinh (đặc biệt dạng tiêm). [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('METHOCARBAMOL'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'GLUCOSAMINE', 'Glucosamine Sulfate', 1500, NULL, 'Cơ xương khớp', 'Chống chỉ định dị ứng hải sản/giáp xác (nếu nguồn chiết xuất vỏ giáp xác), phụ nữ có thai/cho con bú, trẻ < 18 tuổi. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('GLUCOSAMINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'DIACEREIN', 'Diacerein', 100, NULL, 'Cơ xương khớp', 'Khởi đầu 50 mg/ngày 2 tuần đầu để giảm tiêu chảy. Chống chỉ định bệnh viêm ruột (Crohn/loét đại tràng), tắc ruột, bệnh gan hoặc tiền sử bệnh gan, trẻ < 15 tuổi, thai kỳ và cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('DIACEREIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'FEBUXOSTAT', 'Febuxostat', 120, NULL, 'Điều trị Gout', 'Chống chỉ định phối hợp azathioprin hoặc mercaptopurin; thận trọng/tránh ở bệnh nhân bệnh tim thiếu máu cục bộ nặng hoặc suy tim sung huyết. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('FEBUXOSTAT'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'CEPHALEXIN', 'Cephalexin', 4000, NULL, 'Kháng sinh Cephalosporin', 'Chống chỉ định dị ứng cephalosporin hoặc tiền sử sốc phản vệ do penicillin. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('CEPHALEXIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'CEFADROXIL', 'Cefadroxil', 2000, NULL, 'Kháng sinh Cephalosporin', 'Chống chỉ định dị ứng kháng sinh cephalosporin; bắt buộc chỉnh liều khi suy thận theo ClCr. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('CEFADROXIL'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'CEFPODOXIME', 'Cefpodoxime Proxetil', 400, NULL, 'Kháng sinh Cephalosporin', 'Nhiễm khuẩn thông thường tối đa 400 mg/ngày (da/mô mềm người lớn có thể 800 mg/ngày). Chống chỉ định dị ứng cephalosporin và rối loạn porphyrin. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('CEFPODOXIME'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'CEFDINIR', 'Cefdinir', 600, 14, 'Kháng sinh Cephalosporin', 'Trẻ 6 tháng-12 tuổi: 14 mg/kg/ngày (tối đa 600 mg/ngày). Chống chỉ định quá mẫn với cephalosporin. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('CEFDINIR'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'LINCOMYCIN', 'Lincomycin', 2000, NULL, 'Kháng sinh Lincosamide', 'Đường uống 500 mg x 3-4 lần/ngày. Chống chỉ định dị ứng lincomycin/clindamycin, viêm màng não, trẻ sơ sinh < 1 tháng; giảm liều khi suy thận nặng. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('LINCOMYCIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'FOSFOMYCIN', 'Fosfomycin Trometamol', 3000, NULL, 'Kháng sinh đường tiết niệu', 'Đường uống liều duy nhất 3 g cho viêm bàng quang cấp không biến chứng ở nữ. Chống chỉ định suy thận nặng (ClCr < 10 ml/phút), chạy thận nhân tạo, thường không khuyến cáo trẻ < 12 tuổi. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('FOSFOMYCIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'FLUCONAZOLE', 'Fluconazole', 400, NULL, 'Kháng nấm Triazole', 'Candida âm đạo liều duy nhất 150 mg; nấm nặng bệnh viện có thể 800 mg/ngày. Chống chỉ định rối loạn porphyrin cấp, dùng chung cisaprid/terfenadin/pimozid/quinidin. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('FLUCONAZOLE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'ITRACONAZOLE', 'Itraconazole', 400, NULL, 'Kháng nấm Triazole', 'Chống chỉ định dùng chung simvastatin/lovastatin/midazolam uống/cisaprid (ức chế mạnh CYP3A4), suy thất trái/suy tim sung huyết (điều trị nấm móng/da), phụ nữ có thai. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('ITRACONAZOLE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'NIFEDIPINE', 'Nifedipine (SR)', 120, NULL, 'Tim mạch - Chẹn kênh calci', 'Chỉ dùng dạng phóng thích kéo dài; tránh dạng phóng thích nhanh hạ áp cấp cứu. Chống chỉ định sốc tim, hẹp van ĐMC nặng, NMCT cấp trong 4 tuần đầu, dùng chung rifampicin. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('NIFEDIPINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'FELODIPINE', 'Felodipine', 20, NULL, 'Tim mạch - Chẹn kênh calci', 'Chống chỉ định phụ nữ có thai, suy tim mất bù, NMCT cấp, đau thắt ngực không ổn định, tắc nghẽn van tim/đường thoát thất trái. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('FELODIPINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'LISINOPRIL', 'Lisinopril', 40, NULL, 'Tim mạch - Ức chế men chuyển', 'Chống chỉ định tiền sử phù mạch do ACEi, 3 tháng giữa và cuối thai kỳ, phối hợp aliskiren ở bệnh nhân ĐTĐ hoặc suy thận (eGFR < 60). [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('LISINOPRIL'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'ENALAPRIL', 'Enalapril Maleate', 40, NULL, 'Tim mạch - Ức chế men chuyển', 'Chống chỉ định tiền sử phù mạch do ACEi, 3 tháng giữa và cuối thai kỳ, phối hợp aliskiren ở bệnh nhân ĐTĐ hoặc suy thận nặng. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('ENALAPRIL'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'VALSARTAN', 'Valsartan', 320, NULL, 'Tim mạch - Chẹn thụ thể AT1', 'Chống chỉ định suy gan nặng/xơ gan mật/tắc mật, phụ nữ có thai (3 tháng giữa và cuối), phối hợp aliskiren ở bệnh nhân ĐTĐ hoặc suy thận. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('VALSARTAN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'IRBESARTAN', 'Irbesartan', 300, NULL, 'Tim mạch - Chẹn thụ thể AT1', 'Chống chỉ định phụ nữ có thai (3 tháng giữa và cuối), phối hợp aliskiren ở bệnh nhân ĐTĐ hoặc suy thận nặng. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('IRBESARTAN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'CANDESARTAN', 'Candesartan Cilexetil', 32, NULL, 'Tim mạch - Chẹn thụ thể AT1', 'Chống chỉ định phụ nữ có thai (3 tháng giữa và cuối), suy gan nặng/ứ mật, phối hợp aliskiren ở bệnh nhân ĐTĐ. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('CANDESARTAN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'NEBIVOLOL', 'Nebivolol', 40, NULL, 'Tim mạch - Chẹn beta', 'Suy tim mạn tối đa 10 mg/ngày. Chống chỉ định suy gan, suy tim cấp/mất bù, sốc tim, block AV độ 2-3, hen nặng, nhịp < 50 l/p, HATT < 90 mmHg, thai kỳ và cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('NEBIVOLOL'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'CARVEDILOL', 'Carvedilol', 50, NULL, 'Tim mạch - Chẹn beta', 'Suy tim > 85 kg có thể tới 100 mg/ngày theo chuyên khoa. Chống chỉ định suy tim mất bù, hen/COPD co thắt phế quản, block AV độ 2-3, nhịp < 50 l/p, suy gan nặng. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('CARVEDILOL'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'HYDROCHLOROTHIAZIDE', 'Hydrochlorothiazide', 50, NULL, 'Lợi tiểu Thiazide', 'THA tối đa 50 mg/ngày (phù nặng có thể tới 100 mg). Chống chỉ định dị ứng sulfonamid, vô niệu, suy thận (ClCr < 30)/suy gan nặng, hạ kali/natri nặng, tăng canxi máu, gout có triệu chứng. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('HYDROCHLOROTHIAZIDE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'SPIRONOLACTONE', 'Spironolactone', 100, NULL, 'Lợi tiểu giữ kali', 'Cổ trướng/hội chứng thận hư có thể tới 400 mg/ngày dưới giám sát điện giải. Chống chỉ định tăng kali máu, hạ natri nặng, suy thận cấp/vô niệu, bệnh Addison, dùng cùng eplerenone. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('SPIRONOLACTONE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'INDAPAMIDE', 'Indapamide', 2.5, NULL, 'Lợi tiểu giống Thiazide', 'Dạng SR dùng 1,5 mg/ngày. Chống chỉ định dị ứng sulfonamid, suy thận nặng/vô niệu, bệnh não gan/suy gan nặng, hạ kali máu nặng. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('INDAPAMIDE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'SIMVASTATIN', 'Simvastatin', 40, NULL, 'Hạ mỡ máu Statin', 'Dùng cùng amlodipin/diltiazem/verapamil giới hạn tối đa 20 mg/ngày. Chống chỉ định bệnh gan tiến triển, thai kỳ/cho con bú, dùng chung clarithromycin/itraconazole/gemfibrozil (nguy cơ tiêu cơ vân). [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('SIMVASTATIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'TRIMETAZIDINE', 'Trimetazidine 2HCl', 70, NULL, 'Tim mạch - Chống đau thắt ngực', 'Dạng MR 35 mg x 2 lần/ngày (dạng thường 20 mg x 3 lần/ngày). Chống chỉ định bệnh Parkinson/run/hội chứng chân không yên, suy thận nặng (ClCr < 30), thai kỳ và cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('TRIMETAZIDINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'IVABRADINE', 'Ivabradine', 15, NULL, 'Tim mạch - Giảm nhịp xoang', 'Tối đa 7,5 mg x 2 lần/ngày. Chống chỉ định nhịp nghỉ < 70 l/p, sốc tim, NMCT cấp, HA < 90/50, suy tim NYHA III-IV mất bù, block AV độ 3, suy gan nặng, dùng chung ức chế mạnh CYP3A4, thai kỳ/cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('IVABRADINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'RIVAROXABAN', 'Rivaroxaban', 30, NULL, 'Chống đông kháng yếu tố Xa', 'Duy trì tối đa 20 mg/ngày; tấn công DVT/PE 3 tuần đầu 15 mg x 2 = 30 mg/ngày. Chống chỉ định đang chảy máu nặng, nguy cơ xuất huyết lớn, dùng chung chống đông khác, xơ gan Child-Pugh B-C, thai kỳ/cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('RIVAROXABAN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'GLIMEPIRIDE', 'Glimepiride', 8, NULL, 'Đái tháo đường Sulfonylurea', 'Uống vào bữa sáng đầu tiên. Chống chỉ định ĐTĐ típ 1, hôn mê/tiền hôn mê ĐTĐ, nhiễm khuẩn/phẫu thuật nặng, suy gan/thận nặng, thai kỳ/cho con bú, dị ứng sulfonamid. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('GLIMEPIRIDE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'DAPAGLIFLOZIN', 'Dapagliflozin', 10, NULL, 'Đái tháo đường ức chế SGLT2', 'Chống chỉ định ĐTĐ típ 1, nhiễm toan ceton; không khởi trị khi eGFR < 15 ml/phút/1,73m2. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('DAPAGLIFLOZIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'LINAGLIPTIN', 'Linagliptin', 5, NULL, 'Đái tháo đường ức chế DPP-4', 'Liều cố định 5 mg/ngày, không cần chỉnh liều gan/thận. Không dùng cho ĐTĐ típ 1 hoặc nhiễm toan ceton. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('LINAGLIPTIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'VILDAGLIPTIN', 'Vildagliptin', 100, NULL, 'Đái tháo đường ức chế DPP-4', 'Chống chỉ định suy gan nặng hoặc men gan ALT/AST > 2,5 lần giới hạn trên bình thường. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('VILDAGLIPTIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'PIOGLITAZONE', 'Pioglitazone', 45, NULL, 'Đái tháo đường Thiazolidinedione', 'Chống chỉ định suy tim NYHA III-IV, bệnh gan tiến triển/tăng men gan, tiền sử hoặc đang ung thư bàng quang, nhiễm toan ceton. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('PIOGLITAZONE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'ACARBOSE', 'Acarbose', 300, NULL, 'Đái tháo đường ức chế alpha-glucosidase', 'Người ≥ 60 tuổi thường giới hạn 150 mg/ngày. Chống chỉ định viêm ruột mạn/loét đại tràng/tắc ruột, suy thận nặng (eGFR < 25-30), trẻ < 18 tuổi. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('ACARBOSE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'CARBOCISTEINE', 'Carbocisteine', 2250, NULL, 'Tiêu đờm', 'Chống chỉ định loét dạ dày-tá tràng đang hoạt động; thận trọng/tránh trẻ < 2 tuổi tùy chế phẩm. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('CARBOCISTEINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'ERDOSTEINE', 'Erdosteine', 900, NULL, 'Tiêu đờm', 'Chống chỉ định suy gan/xơ gan nặng, suy thận nặng (ClCr < 25), loét dạ dày-tá tràng tiến triển, phụ nữ có thai và cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('ERDOSTEINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'DEXTROMETHORPHAN', 'Dextromethorphan HBr', 120, NULL, 'Giảm ho', 'Trẻ 6-12 tuổi tối đa 60 mg, trẻ 2-6 tuổi tối đa 30 mg/24h. Chống chỉ định trẻ < 2 tuổi, đang dùng IMAO, ho có nhiều đờm/hen suyễn/khí phế thũng. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('DEXTROMETHORPHAN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'LANSOPRAZOLE', 'Lansoprazole', 60, NULL, 'Ức chế bơm proton (PPI)', 'GERD/loét 15-30 mg/ngày; hội chứng Zollinger-Ellison theo chuyên khoa có thể tới 180 mg/ngày. Chống chỉ định quá mẫn dẫn chất benzimidazole. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('LANSOPRAZOLE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'RABEPRAZOLE', 'Rabeprazole Sodium', 40, NULL, 'Ức chế bơm proton (PPI)', 'Loét/GERD 10-20 mg/ngày; hội chứng ZE có thể tới 120 mg/ngày. Chống chỉ định quá mẫn benzimidazole, trẻ < 12 tuổi. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('RABEPRAZOLE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'FAMOTIDINE', 'Famotidine', 40, NULL, 'Kháng thụ thể H2 dạ dày', 'Loét dạ dày-tá tràng 40 mg/ngày (hội chứng ZE chuyên khoa có thể cao hơn). Chống chỉ định quá mẫn với thuốc kháng H2. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('FAMOTIDINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'SUCRALFATE', 'Sucralfate', 8000, NULL, 'Bảo vệ niêm mạc dạ dày', 'Chứa nhôm tạo phức chelat: uống cách ciprofloxacin ≥ 2 giờ, cách levothyroxine ≥ 4 giờ. Chống chỉ định quá mẫn thành phần. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('SUCRALFATE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'TRIMEBUTINE', 'Trimebutine Maleate', 600, NULL, 'Điều hòa nhu động ruột', 'Chống chỉ định quá mẫn trimebutine; thận trọng dùng viên hàm lượng cao cho trẻ em. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('TRIMEBUTINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'MEBEVERINE', 'Mebeverine HCl', 405, NULL, 'Chống co thắt tiêu hóa', 'Viên thường 135 mg x 3 lần/ngày trước ăn 20 phút (hoặc dạng SR 200 mg x 2 lần). Không khuyến cáo cho phụ nữ có thai/cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('MEBEVERINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'ALVERINE', 'Alverine Citrate', 360, NULL, 'Chống co thắt tiêu hóa', 'Chống chỉ định tắc ruột, liệt ruột; thận trọng/tránh dùng ở phụ nữ có thai và cho con bú tùy chế phẩm. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('ALVERINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'LOPERAMIDE', 'Loperamide HCl', 16, NULL, 'Điều trị tiêu chảy cấp', 'Tự điều trị không kê đơn tối đa 8 mg/ngày. Chống chỉ định trẻ < 12 tuổi, lỵ cấp (sốt cao/phân máu), tắc ruột/trướng bụng, viêm đại tràng giả mạc do kháng sinh. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('LOPERAMIDE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'URSODEOXYCHOLIC_ACID', 'Ursodeoxycholic Acid', 1000, 15, 'Gan mật', 'Liều chuẩn 8-15 mg/kg/ngày. Chống chỉ định sỏi mật cản quang/vôi hóa, viêm túi mật cấp, túi mật mất chức năng, bệnh ruột/gan cản trở chu trình gan-ruột muối mật. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('URSODEOXYCHOLIC_ACID'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'SILYMARIN', 'Silymarin', 400, NULL, 'Hỗ trợ bảo vệ gan', 'Chống chỉ định quá mẫn cây kế sữa, hôn mê gan, vàng da tắc mật nặng, xơ gan ứ mật tiên phát; thận trọng phụ nữ có thai/cho con bú. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('SILYMARIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'DESLORATADINE', 'Desloratadine', 5, NULL, 'Kháng Histamin thế hệ 2', 'Chống chỉ định quá mẫn desloratadine hoặc loratadine. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('DESLORATADINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'LEVOCETIRIZINE', 'Levocetirizine 2HCl', 5, NULL, 'Kháng Histamin thế hệ 2', 'Trẻ 6-11 tuổi tối đa 2,5 mg/ngày. Chống chỉ định suy thận giai đoạn cuối (ClCr < 10 ml/phút), chạy thận nhân tạo, quá mẫn cetirizine/piperazin. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('LEVOCETIRIZINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'BILASTINE', 'Bilastine', 20, NULL, 'Kháng Histamin thế hệ 2', 'Chống chỉ định quá mẫn, trẻ < 12 tuổi (dạng viên 20 mg); thận trọng suy gan/thận nặng. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('BILASTINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'RUPATADINE', 'Rupatadine', 10, NULL, 'Kháng Histamin thế hệ 2', 'Chống chỉ định suy gan/thận nặng, trẻ < 12 tuổi, thai kỳ/cho con bú, dùng chung chất ức chế mạnh CYP3A4 (clarithromycin/ketoconazole) gây kéo dài QT. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('RUPATADINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'PREGABALIN', 'Pregabalin', 600, NULL, 'Đau thần kinh / Chống co giật', 'Chống chỉ định quá mẫn, trẻ < 18 tuổi; cần chỉnh liều theo chức năng thận và không ngừng đột ngột. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('PREGABALIN'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'PIRACETAM', 'Piracetam', 4800, NULL, 'Thần kinh - Tuần hoàn não', 'Điều trị ngoại trú tâm thần thực thể tối đa 4,8 g/ngày (giật rung cơ vỏ não chuyên khoa cao hơn). Chống chỉ định suy thận nặng (ClCr < 20), xuất huyết não, múa giật Huntington. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('PIRACETAM'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'TERBINAFINE', 'Terbinafine HCl', 250, NULL, 'Da liễu - Kháng nấm toàn thân', 'Chống chỉ định bệnh gan cấp/mạn tính, phụ nữ cho con bú; thận trọng phụ nữ có thai. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('TERBINAFINE'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'FOLIC_ACID', 'Acid Folic (Vitamin B9)', 5, NULL, 'Vitamin & Khoáng chất', 'Không dùng đơn độc trong thiếu máu ác tính chưa rõ nguyên nhân (thiếu B12) vì dễ che lấp triệu chứng tổn thương thần kinh. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('FOLIC_ACID'));

INSERT INTO public.active_ingredients (code, name, max_daily_mg, max_daily_mg_per_kg, category, warning_note)
SELECT 'MECOBALAMIN', 'Mecobalamin (Vitamin B12 hoạt hóa)', 1.5, NULL, 'Vitamin & Khoáng chất', 'Đường uống 500-1.500 mcg/ngày. Thận trọng/chống chỉ định theo dõi ở bệnh nhân khối u ác tính. [Nguồn: Dược thư Quốc gia VN 2022]'
WHERE NOT EXISTS (SELECT 1 FROM public.active_ingredients ai WHERE upper(ai.code) = upper('MECOBALAMIN'));

-- 2. Thêm 61 thuốc dùng chung mới (drugs — chỉ các cột hiện có trên DB production)
INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'NAPROXEN_500', 'Naproxen 500mg', 'Viên nén', 'viên', 'AFTER_MEAL', 2, 3500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('NAPROXEN_500'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'TRAMADOL_50', 'Tramadol 50mg', 'Viên nang', 'viên', 'ANYTIME', 3, 4500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('TRAMADOL_50'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'ARCOXIA_90', 'Arcoxia 90mg (Etoricoxib)', 'Viên nén bao phim', 'viên', 'AFTER_MEAL', 1, 22000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('ARCOXIA_90'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'PIROXICAM_20', 'Feldene 20mg (Piroxicam)', 'Viên nang', 'viên', 'AFTER_MEAL', 1, 3000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('PIROXICAM_20'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'MYDOCALM_150', 'Mydocalm 150mg (Tolperisone)', 'Viên nén bao phim', 'viên', 'AFTER_MEAL', 2, 6000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('MYDOCALM_150'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'METHOCARBAMOL_500', 'Methocarbamol 500mg', 'Viên nén', 'viên', 'AFTER_MEAL', 3, 2500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('METHOCARBAMOL_500'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'GLUCOSAMINE_1500', 'Glucosamine 1500mg', 'Gói bột / Viên nén', 'viên', 'AFTER_MEAL', 1, 6000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('GLUCOSAMINE_1500'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'ARTRODAR_50', 'Artrodar 50mg (Diacerein)', 'Viên nang', 'viên', 'AFTER_MEAL', 2, 9500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('ARTRODAR_50'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'FEBURIC_40', 'Feburic 40mg (Febuxostat)', 'Viên nén bao phim', 'viên', 'ANYTIME', 1, 11000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('FEBURIC_40'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'KEFLEX_500', 'Cephalexin 500mg', 'Viên nang', 'viên', 'ANYTIME', 3, 2000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('KEFLEX_500'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'CEFADROXIL_500', 'Cefadroxil 500mg', 'Viên nang', 'viên', 'ANYTIME', 2, 2500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('CEFADROXIL_500'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'VANTIN_200', 'Cefpodoxime 200mg', 'Viên nén bao phim', 'viên', 'AFTER_MEAL', 2, 9000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('VANTIN_200'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'OMNICEF_300', 'Cefdinir 300mg', 'Viên nang', 'viên', 'ANYTIME', 2, 12000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('OMNICEF_300'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'LINCOCIN_500', 'Lincomycin 500mg', 'Viên nang', 'viên', 'BEFORE_MEAL', 3, 3000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('LINCOCIN_500'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'MONUROL_3G', 'Monurol 3g (Fosfomycin)', 'Gói cốm pha uống', 'gói', 'BEFORE_MEAL', 1, 115000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('MONUROL_3G'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'DIFLUCAN_150', 'Fluconazole 150mg', 'Viên nang', 'viên', 'ANYTIME', 1, 18000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('DIFLUCAN_150'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'SPORANOX_100', 'Itraconazole 100mg', 'Viên nang', 'viên', 'AFTER_MEAL', 2, 15000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('SPORANOX_100'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'ADALAT_LA_30', 'Adalat LA 30mg (Nifedipine SR)', 'Viên giải phóng kéo dài', 'viên', 'ANYTIME', 1, 12000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('ADALAT_LA_30'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'PLENDIL_5', 'Plendil 5mg (Felodipine)', 'Viên phóng thích kéo dài', 'viên', 'ANYTIME', 1, 7500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('PLENDIL_5'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'ZESTRIL_10', 'Lisinopril 10mg', 'Viên nén', 'viên', 'ANYTIME', 1, 3000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('ZESTRIL_10'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'RENITEC_5', 'Enalapril 5mg', 'Viên nén', 'viên', 'ANYTIME', 1, 2000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('RENITEC_5'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'DIOVAN_80', 'Diovan 80mg (Valsartan)', 'Viên nén bao phim', 'viên', 'ANYTIME', 1, 11000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('DIOVAN_80'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'APROVEL_150', 'Aprovel 150mg (Irbesartan)', 'Viên nén', 'viên', 'ANYTIME', 1, 10500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('APROVEL_150'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'ATACAND_8', 'Atacand 8mg (Candesartan)', 'Viên nén', 'viên', 'ANYTIME', 1, 9000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('ATACAND_8'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'NEBILET_5', 'Nebilet 5mg (Nebivolol)', 'Viên nén', 'viên', 'ANYTIME', 1, 9500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('NEBILET_5'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'DILATREND_6_25', 'Carvedilol 6.25mg', 'Viên nén', 'viên', 'AFTER_MEAL', 2, 3500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('DILATREND_6_25'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'HCTZ_25', 'Hydrochlorothiazide 25mg', 'Viên nén', 'viên', 'AFTER_MEAL', 1, 1000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('HCTZ_25'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'ALDACTONE_25', 'Spironolactone 25mg', 'Viên nén', 'viên', 'AFTER_MEAL', 1, 2500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('ALDACTONE_25'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'NATRILIX_SR_1_5', 'Natrilix SR 1.5mg (Indapamide)', 'Viên phóng thích kéo dài', 'viên', 'ANYTIME', 1, 6000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('NATRILIX_SR_1_5'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'ZOCOR_20', 'Simvastatin 20mg', 'Viên nén bao phim', 'viên', 'ANYTIME', 1, 3500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('ZOCOR_20'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'VASTAREL_MR_35', 'Vastarel MR 35mg (Trimetazidine)', 'Viên phóng thích biến đổi', 'viên', 'AFTER_MEAL', 2, 6500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('VASTAREL_MR_35'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'PROCORALAN_5', 'Procoralan 5mg (Ivabradine)', 'Viên nén bao phim', 'viên', 'AFTER_MEAL', 2, 13000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('PROCORALAN_5'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'XARELTO_20', 'Xarelto 20mg (Rivaroxaban)', 'Viên nén bao phim', 'viên', 'AFTER_MEAL', 1, 68000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('XARELTO_20'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'AMARYL_2', 'Amaryl 2mg (Glimepiride)', 'Viên nén', 'viên', 'BEFORE_MEAL', 1, 5500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('AMARYL_2'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'FORXIGA_10', 'Forxiga 10mg (Dapagliflozin)', 'Viên nén bao phim', 'viên', 'ANYTIME', 1, 25000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('FORXIGA_10'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'TRAJENTA_5', 'Trajenta 5mg (Linagliptin)', 'Viên nén bao phim', 'viên', 'ANYTIME', 1, 24000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('TRAJENTA_5'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'GALVUS_50', 'Galvus 50mg (Vildagliptin)', 'Viên nén', 'viên', 'ANYTIME', 2, 13000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('GALVUS_50'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'ACTOS_15', 'Pioglitazone 15mg', 'Viên nén', 'viên', 'ANYTIME', 1, 4000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('ACTOS_15'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'GLUCOBAY_50', 'Glucobay 50mg (Acarbose)', 'Viên nén', 'viên', 'BEFORE_MEAL', 3, 4500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('GLUCOBAY_50'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'RHINATHIOL_375', 'Carbocisteine 375mg', 'Viên nang', 'viên', 'AFTER_MEAL', 3, 2500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('RHINATHIOL_375'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'ERDOSTEINE_300', 'Erdosteine 300mg', 'Viên nang', 'viên', 'ANYTIME', 2, 6500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('ERDOSTEINE_300'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'DEXTROMETHORPHAN_15', 'Dextromethorphan 15mg', 'Viên nén', 'viên', 'ANYTIME', 3, 1000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('DEXTROMETHORPHAN_15'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'LANZOR_30', 'Lansoprazole 30mg', 'Viên nang kháng dịch vị', 'viên', 'BEFORE_MEAL', 1, 4500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('LANZOR_30'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'PARIET_20', 'Pariet 20mg (Rabeprazole)', 'Viên bao tan trong ruột', 'viên', 'BEFORE_MEAL', 1, 16000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('PARIET_20'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'FAMOTIDINE_40', 'Famotidine 40mg', 'Viên nén bao phim', 'viên', 'BEFORE_MEAL', 1, 1500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('FAMOTIDINE_40'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'SUCRALFATE_1G', 'Sucralfate 1g (Gói bảo vệ dạ dày)', 'Gói hỗn dịch uống', 'gói', 'BEFORE_MEAL', 3, 3500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('SUCRALFATE_1G'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'DEBRIDAT_100', 'Debridat 100mg (Trimebutine)', 'Viên nén bao phim', 'viên', 'BEFORE_MEAL', 3, 4500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('DEBRIDAT_100'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'DUSPATALIN_135', 'Duspatalin 135mg (Mebeverine)', 'Viên nén bao đường', 'viên', 'BEFORE_MEAL', 3, 6000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('DUSPATALIN_135'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'SPASMAVERINE_40', 'Alverine 60mg (Chống co thắt)', 'Viên nang', 'viên', 'ANYTIME', 3, 2000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('SPASMAVERINE_40'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'IMODIUM_2', 'Loperamide 2mg', 'Viên nang', 'viên', 'ANYTIME', 2, 1200, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('IMODIUM_2'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'URSO_250', 'Ursofalk 250mg (UDCA)', 'Viên nang', 'viên', 'AFTER_MEAL', 2, 11000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('URSO_250'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'LEGALON_140', 'Silymarin 140mg', 'Viên nang', 'viên', 'AFTER_MEAL', 2, 5000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('LEGALON_140'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'AERIUS_5', 'Aerius 5mg (Desloratadine)', 'Viên nén bao phim', 'viên', 'ANYTIME', 1, 9000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('AERIUS_5'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'XYZAL_5', 'Xyzal 5mg (Levocetirizine)', 'Viên nén bao phim', 'viên', 'ANYTIME', 1, 8500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('XYZAL_5'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'BILAXTEN_20', 'Bilaxten 20mg (Bilastine)', 'Viên nén', 'viên', 'BEFORE_MEAL', 1, 11000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('BILAXTEN_20'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'RUPAFIN_10', 'Rupafin 10mg (Rupatadine)', 'Viên nén', 'viên', 'ANYTIME', 1, 10000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('RUPAFIN_10'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'LYRICA_75', 'Lyrica 75mg (Pregabalin)', 'Viên nang', 'viên', 'ANYTIME', 2, 16000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('LYRICA_75'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'NOOTROPIL_800', 'Piracetam 800mg', 'Viên nén bao phim', 'viên', 'ANYTIME', 2, 3000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('NOOTROPIL_800'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'LAMISIL_250', 'Terbinafine 250mg', 'Viên nén', 'viên', 'AFTER_MEAL', 1, 18000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('LAMISIL_250'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'FOLIC_ACID_5', 'Acid Folic 5mg', 'Viên nén', 'viên', 'ANYTIME', 1, 500, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('FOLIC_ACID_5'));

INSERT INTO public.drugs (clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global)
SELECT NULL, 'METHYCOBAL_500', 'Methycobal 500mcg (Mecobalamin)', 'Viên nén bao đường', 'viên', 'AFTER_MEAL', 3, 4000, true
WHERE NOT EXISTS (SELECT 1 FROM public.drugs dg WHERE dg.is_global = true AND upper(dg.code) = upper('METHYCOBAL_500'));

-- 3. Liên kết thuốc - hoạt chất (drug_ingredients)
INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 500
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('NAPROXEN_500') AND upper(ai.code) = upper('NAPROXEN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 50
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('TRAMADOL_50') AND upper(ai.code) = upper('TRAMADOL')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 90
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('ARCOXIA_90') AND upper(ai.code) = upper('ETORICOXIB')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 20
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('PIROXICAM_20') AND upper(ai.code) = upper('PIROXICAM')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 150
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('MYDOCALM_150') AND upper(ai.code) = upper('TOLPERISONE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 500
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('METHOCARBAMOL_500') AND upper(ai.code) = upper('METHOCARBAMOL')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 1500
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('GLUCOSAMINE_1500') AND upper(ai.code) = upper('GLUCOSAMINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 50
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('ARTRODAR_50') AND upper(ai.code) = upper('DIACEREIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 40
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('FEBURIC_40') AND upper(ai.code) = upper('FEBUXOSTAT')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 500
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('KEFLEX_500') AND upper(ai.code) = upper('CEPHALEXIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 500
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('CEFADROXIL_500') AND upper(ai.code) = upper('CEFADROXIL')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 200
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('VANTIN_200') AND upper(ai.code) = upper('CEFPODOXIME')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 300
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('OMNICEF_300') AND upper(ai.code) = upper('CEFDINIR')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 500
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('LINCOCIN_500') AND upper(ai.code) = upper('LINCOMYCIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 3000
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('MONUROL_3G') AND upper(ai.code) = upper('FOSFOMYCIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 150
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('DIFLUCAN_150') AND upper(ai.code) = upper('FLUCONAZOLE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 100
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('SPORANOX_100') AND upper(ai.code) = upper('ITRACONAZOLE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 30
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('ADALAT_LA_30') AND upper(ai.code) = upper('NIFEDIPINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('PLENDIL_5') AND upper(ai.code) = upper('FELODIPINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 10
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('ZESTRIL_10') AND upper(ai.code) = upper('LISINOPRIL')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('RENITEC_5') AND upper(ai.code) = upper('ENALAPRIL')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 80
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('DIOVAN_80') AND upper(ai.code) = upper('VALSARTAN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 150
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('APROVEL_150') AND upper(ai.code) = upper('IRBESARTAN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 8
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('ATACAND_8') AND upper(ai.code) = upper('CANDESARTAN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('NEBILET_5') AND upper(ai.code) = upper('NEBIVOLOL')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 6.25
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('DILATREND_6_25') AND upper(ai.code) = upper('CARVEDILOL')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 25
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('HCTZ_25') AND upper(ai.code) = upper('HYDROCHLOROTHIAZIDE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 25
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('ALDACTONE_25') AND upper(ai.code) = upper('SPIRONOLACTONE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 1.5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('NATRILIX_SR_1_5') AND upper(ai.code) = upper('INDAPAMIDE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 20
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('ZOCOR_20') AND upper(ai.code) = upper('SIMVASTATIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 35
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('VASTAREL_MR_35') AND upper(ai.code) = upper('TRIMETAZIDINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('PROCORALAN_5') AND upper(ai.code) = upper('IVABRADINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 20
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('XARELTO_20') AND upper(ai.code) = upper('RIVAROXABAN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 2
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('AMARYL_2') AND upper(ai.code) = upper('GLIMEPIRIDE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 10
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('FORXIGA_10') AND upper(ai.code) = upper('DAPAGLIFLOZIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('TRAJENTA_5') AND upper(ai.code) = upper('LINAGLIPTIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 50
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('GALVUS_50') AND upper(ai.code) = upper('VILDAGLIPTIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 15
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('ACTOS_15') AND upper(ai.code) = upper('PIOGLITAZONE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 50
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('GLUCOBAY_50') AND upper(ai.code) = upper('ACARBOSE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 375
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('RHINATHIOL_375') AND upper(ai.code) = upper('CARBOCISTEINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 300
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('ERDOSTEINE_300') AND upper(ai.code) = upper('ERDOSTEINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 15
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('DEXTROMETHORPHAN_15') AND upper(ai.code) = upper('DEXTROMETHORPHAN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 30
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('LANZOR_30') AND upper(ai.code) = upper('LANSOPRAZOLE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 20
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('PARIET_20') AND upper(ai.code) = upper('RABEPRAZOLE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 40
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('FAMOTIDINE_40') AND upper(ai.code) = upper('FAMOTIDINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 1000
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('SUCRALFATE_1G') AND upper(ai.code) = upper('SUCRALFATE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 100
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('DEBRIDAT_100') AND upper(ai.code) = upper('TRIMEBUTINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 135
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('DUSPATALIN_135') AND upper(ai.code) = upper('MEBEVERINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 60
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('SPASMAVERINE_40') AND upper(ai.code) = upper('ALVERINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 2
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('IMODIUM_2') AND upper(ai.code) = upper('LOPERAMIDE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 250
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('URSO_250') AND upper(ai.code) = upper('URSODEOXYCHOLIC_ACID')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 140
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('LEGALON_140') AND upper(ai.code) = upper('SILYMARIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('AERIUS_5') AND upper(ai.code) = upper('DESLORATADINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('XYZAL_5') AND upper(ai.code) = upper('LEVOCETIRIZINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 20
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('BILAXTEN_20') AND upper(ai.code) = upper('BILASTINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 10
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('RUPAFIN_10') AND upper(ai.code) = upper('RUPATADINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 75
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('LYRICA_75') AND upper(ai.code) = upper('PREGABALIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 800
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('NOOTROPIL_800') AND upper(ai.code) = upper('PIRACETAM')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 250
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('LAMISIL_250') AND upper(ai.code) = upper('TERBINAFINE')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('FOLIC_ACID_5') AND upper(ai.code) = upper('FOLIC_ACID')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

INSERT INTO public.drug_ingredients (drug_id, ingredient_id, amount_mg)
SELECT dg.id, ai.id, 0.5
FROM public.drugs dg CROSS JOIN public.active_ingredients ai
WHERE dg.is_global = true AND upper(dg.code) = upper('METHYCOBAL_500') AND upper(ai.code) = upper('MECOBALAMIN')
ON CONFLICT (drug_id, ingredient_id) DO NOTHING;

-- 4. Thêm 25 cặp tương tác thuốc đã đối chiếu Dược thư Quốc gia VN (kiểm tra 2 chiều)
INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Clarithromycin ức chế mạnh CYP3A4 làm tăng vọt nồng độ simvastatin, nguy cơ tiêu cơ vân cấp và suy thận.', 'Chống chỉ định phối hợp; đổi sang azithromycin hoặc tạm ngừng statin. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SIMVASTATIN') AND upper(b.code) = upper('CLARITHROMYCIN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Itraconazole ức chế mạnh CYP3A4 làm tăng rất cao nguy cơ đau cơ, tiêu cơ vân cấp.', 'Chống chỉ định phối hợp. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SIMVASTATIN') AND upper(b.code) = upper('ITRACONAZOLE')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'MODERATE', 0, 'Fluconazole ức chế CYP3A4 mức độ vừa, làm tăng nguy cơ độc tính cơ của simvastatin.', 'Theo dõi đau/mỏi cơ, cân nhắc giảm liều simvastatin hoặc đổi statin ít qua CYP3A4. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SIMVASTATIN') AND upper(b.code) = upper('FLUCONAZOLE')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'MODERATE', 0, 'Amlodipine làm tăng phơi nhiễm simvastatin trong huyết tương.', 'Giới hạn liều simvastatin tối đa 20 mg/ngày khi phối hợp với amlodipine. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SIMVASTATIN') AND upper(b.code) = upper('AMLODIPINE')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Itraconazole ức chế mạnh CYP3A4 làm tăng nồng độ statin chuyển hóa qua gan, tăng nguy cơ tiêu cơ vân.', 'Tránh phối hợp; tạm ngừng statin hoặc đổi thuốc kháng nấm/statin phù hợp. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('ATORVASTATIN') AND upper(b.code) = upper('ITRACONAZOLE')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Hiệp đồng giữ kali máu gây tăng kali huyết nghiêm trọng và nguy cơ loạn nhịp tim.', 'Thận trọng tối đa; chỉ phối hợp theo chuyên khoa kèm theo dõi kali máu và chức năng thận sát. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SPIRONOLACTONE') AND upper(b.code) = upper('ENALAPRIL')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Lợi tiểu giữ kali phối hợp ACEi làm tăng mạnh nguy cơ tăng kali máu và suy thận.', 'Theo dõi điện giải đồ và creatinin định kỳ nếu bắt buộc phối hợp. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SPIRONOLACTONE') AND upper(b.code) = upper('LISINOPRIL')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Lợi tiểu giữ kali phối hợp ACEi làm tăng nguy cơ tăng kali huyết nguy hiểm.', 'Theo dõi sát nồng độ kali máu và chức năng thận. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SPIRONOLACTONE') AND upper(b.code) = upper('PERINDOPRIL')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Chẹn thụ thể AT1 (ARB) làm giảm aldosterone, cộng hưởng giữ kali với spironolactone.', 'Theo dõi kali huyết và chức năng thận định kỳ. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SPIRONOLACTONE') AND upper(b.code) = upper('LOSARTAN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'ARB kết hợp lợi tiểu giữ kali làm tăng nguy cơ tăng kali huyết nặng.', 'Chỉ dùng khi có giám sát điện giải đồ định kỳ. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SPIRONOLACTONE') AND upper(b.code) = upper('VALSARTAN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Cộng hưởng giữ kali máu giữa spironolactone và irbesartan.', 'Theo dõi sát kali máu và creatinin huyết thanh. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SPIRONOLACTONE') AND upper(b.code) = upper('IRBESARTAN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Cộng hưởng giữ kali máu giữa spironolactone và candesartan.', 'Theo dõi sát kali máu và chức năng thận. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SPIRONOLACTONE') AND upper(b.code) = upper('CANDESARTAN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Cộng hưởng giữ kali máu giữa spironolactone và telmisartan.', 'Theo dõi sát kali máu và chức năng thận. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SPIRONOLACTONE') AND upper(b.code) = upper('TELMISARTAN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Phong bế kép hệ renin-angiotensin làm tăng nguy cơ tụt huyết áp, tăng kali máu và suy thận cấp.', 'Không khuyến cáo phối hợp thường quy ACEi với ARB. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('ENALAPRIL') AND upper(b.code) = upper('LOSARTAN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Phong bế kép hệ renin-angiotensin gây tụt áp, suy thận cấp và tăng kali huyết.', 'Không phối hợp đồng thời ACEi và ARB. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('LISINOPRIL') AND upper(b.code) = upper('VALSARTAN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Itraconazole ức chế mạnh CYP3A4 và P-gp làm tăng mạnh nồng độ rivaroxaban, tăng nguy cơ xuất huyết nặng.', 'Tránh dùng chung thuốc chống nấm azol toàn thân với rivaroxaban. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('RIVAROXABAN') AND upper(b.code) = upper('ITRACONAZOLE')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Clarithromycin ức chế mạnh CYP3A4/P-gp làm tăng nồng độ rivaroxaban và nguy cơ chảy máu.', 'Hết sức thận trọng hoặc đổi sang kháng sinh ít tương tác hơn. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('RIVAROXABAN') AND upper(b.code) = upper('CLARITHROMYCIN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'MODERATE', 0, 'Fluconazole làm tăng phơi nhiễm rivaroxaban, tăng nguy cơ xuất huyết (nặng hơn khi suy thận).', 'Theo dõi dấu hiệu chảy máu sát sao hoặc cân nhắc đổi thuốc chống nấm. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('RIVAROXABAN') AND upper(b.code) = upper('FLUCONAZOLE')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Phối hợp hai thuốc chống đông làm tăng rất cao nguy cơ xuất huyết nội tạng và tiêu hóa.', 'Chống chỉ định dùng đồng thời (trừ giai đoạn chuyển đổi phác đồ có kiểm soát chuyên khoa). [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('RIVAROXABAN') AND upper(b.code) = upper('WARFARIN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'MODERATE', 2, 'Cation nhôm trong sucralfate tạo phức chelat làm giảm nghiêm trọng hấp thu ciprofloxacin.', 'Uống ciprofloxacin cách sucralfate ít nhất 2 giờ (trước hoặc sau). [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SUCRALFATE') AND upper(b.code) = upper('CIPROFLOXACIN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'MODERATE', 4, 'Sucralfate gắn kết levothyroxine tại đường tiêu hóa làm giảm hiệu quả điều trị suy giáp.', 'Uống cách nhau ít nhất 4 giờ. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('SUCRALFATE') AND upper(b.code) = upper('LEVOTHYROXINE')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'MODERATE', 6, 'Ciprofloxacin có thể làm giảm nồng độ levothyroxine trong huyết tương gây tăng TSH/triệu chứng suy giáp.', 'Uống cách nhau ít nhất 6 giờ và theo dõi chức năng tuyến giáp. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('CIPROFLOXACIN') AND upper(b.code) = upper('LEVOTHYROXINE')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Itraconazole ức chế mạnh CYP3A4 làm tăng nồng độ ivabradine gây nhịp chậm quá mức nguy hiểm.', 'Chống chỉ định phối hợp. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('IVABRADINE') AND upper(b.code) = upper('ITRACONAZOLE')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Clarithromycin ức chế mạnh CYP3A4 làm tích tụ ivabradine gây chậm nhịp xoang nặng.', 'Chống chỉ định phối hợp. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('IVABRADINE') AND upper(b.code) = upper('CLARITHROMYCIN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

INSERT INTO public.ingredient_interactions (ingredient_a_id, ingredient_b_id, severity, min_separation_hours, mechanism, clinical_advice)
SELECT a.id, b.id, 'SEVERE', 0, 'Ức chế mạnh CYP3A4 làm tăng nồng độ rupatadine, nguy cơ độc tính tim mạch/kéo dài khoảng QT.', 'Chống chỉ định phối hợp; đổi sang kháng sinh hoặc kháng histamin khác. [Nguồn: Dược thư Quốc gia VN 2022]'
FROM public.active_ingredients a CROSS JOIN public.active_ingredients b
WHERE upper(a.code) = upper('RUPATADINE') AND upper(b.code) = upper('CLARITHROMYCIN')
  AND NOT EXISTS (
    SELECT 1 FROM public.ingredient_interactions ii
    WHERE (ii.ingredient_a_id = a.id AND ii.ingredient_b_id = b.id)
       OR (ii.ingredient_a_id = b.id AND ii.ingredient_b_id = a.id)
  );

COMMIT;
