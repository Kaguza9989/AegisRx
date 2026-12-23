# Đề xuất Mở rộng Danh mục Thuốc AegisRx (~150 hoạt chất tuyến phòng khám nhỏ)

> **Trạng thái:** Chỉ đề xuất & xuất file SQL thêm mới (`INSERT` only). **CHƯA chạy trên Supabase**, chờ duyệt.
> **File SQL kèm theo:** [20261223_formulary_expansion_additive.sql](file:///c:/IT%20got%20talent/aegisrx/supabase/migrations/20261223_formulary_expansion_additive.sql)
> **Nguồn tham chiếu chính:** *Dược thư Quốc gia Việt Nam — Bộ Y tế (Ấn bản lần 3, 2022)* và *Tờ hướng dẫn sử dụng thuốc được Cục Quản lý Dược (Bộ Y tế) phê duyệt*. Mọi thuốc mới trong đề xuất đều gắn trạng thái `PENDING_REVIEW` để dược sĩ rà soát trước khi xác nhận lâm sàng.

---

## 1. Số liệu hiện trạng (chỉ đọc)

| Hạng mục | Trên Supabase DB hiện tại | Trong `formulary-catalog.ts` (trước mở rộng) | Thêm mới (SQL chỉ thêm) | Sau khi duyệt & chạy SQL |
| :--- | :---: | :---: | :---: | :---: |
| Số thuốc (`drugs`) | **73** (73 global, 0 riêng) | 73 | **+61** | **134** |
| Số hoạt chất (`active_ingredients`) | **71** | 71 | **+61** | **132** |
| Liên kết thuốc – hoạt chất (`drug_ingredients`) | **80** | 80 | **+61** | **141** |
| Cặp tương tác (`ingredient_interactions`) | **37** | 36 | **+25** | **62** (DB) / **61** (code) |

*(Ngoài 132 hoạt chất đã đủ dữ liệu đường uống trong SQL, còn **22 hoạt chất** được liệt kê riêng ở Mục 4 — KHÔNG đưa vào SQL — nâng tổng đề xuất bao phủ lên **154 hoạt chất** thuộc 11 nhóm bệnh lý.)*

---

## 2. Bảng tóm tắt theo 11 nhóm điều trị

| # | Nhóm điều trị | Hoạt chất hiện có (71) | Thêm mới vào SQL (+61) | Để riêng chưa đưa vào SQL (22) | Tổng đề xuất |
| :-: | :--- | :---: | :---: | :---: | :---: |
| 1 | Giảm đau – Hạ sốt | 4 (`PARACETAMOL`, `CAFFEINE`, `IBUPROFEN`, `ASPIRIN`) | **+2** (`NAPROXEN`, `TRAMADOL`) | 1 (`Nefopam`) | **7** |
| 2 | Cơ xương khớp – Gout | 6 (`MELOXICAM`, `CELECOXIB`, `DICLOFENAC`, `ALLOPURINOL`, `COLCHICINE`, `EPERISONE`) | **+7** (`ETORICOXIB`, `PIROXICAM`, `TOLPERISONE`, `METHOCARBAMOL`, `GLUCOSAMINE`, `DIACEREIN`, `FEBUXOSTAT`) | 0 | **13** |
| 3 | Kháng sinh – Kháng nấm – Kháng khuẩn (& Tẩy giun) | 13 (`AMOXICILLIN`, `CLAVULANIC_ACID`, `CEFUROXIME`, `CEFIXIME`, `CLARITHROMYCIN`, `AZITHROMYCIN`, `CIPROFLOXACIN`, `LEVOFLOXACIN`, `DOXYCYCLINE`, `METRONIDAZOLE`, `COTRIMOXAZOLE`, `ACYCLOVIR`, `MEBENDAZOLE`) | **+8** (`CEPHALEXIN`, `CEFADROXIL`, `CEFPODOXIME`, `CEFDINIR`, `LINCOMYCIN`, `FOSFOMYCIN`, `FLUCONAZOLE`, `ITRACONAZOLE`) | 2 (`Spiramycin`, `Nystatin`) | **23** |
| 4 | Tim mạch – Huyết áp – Mỡ máu – Đông máu | 12 (`AMLODIPINE`, `PERINDOPRIL`, `LOSARTAN`, `TELMISARTAN`, `BISOPROLOL`, `METOPROLOL`, `FUROSEMIDE`, `ATORVASTATIN`, `ROSUVASTATIN`, `FENOFIBRATE`, `CLOPIDOGREL`, `WARFARIN`) | **+16** (`NIFEDIPINE`, `FELODIPINE`, `LISINOPRIL`, `ENALAPRIL`, `VALSARTAN`, `IRBESARTAN`, `CANDESARTAN`, `NEBIVOLOL`, `CARVEDILOL`, `HYDROCHLOROTHIAZIDE`, `SPIRONOLACTONE`, `INDAPAMIDE`, `SIMVASTATIN`, `TRIMETAZIDINE`, `IVABRADINE`, `RIVAROXABAN`) | 0 | **28** |
| 5 | Tiểu đường (& Tuyến giáp) | 5 (`METFORMIN`, `GLICLAZIDE`, `SITAGLIPTIN`, `EMPAGLIFLOZIN`, `LEVOTHYROXINE`) | **+6** (`GLIMEPIRIDE`, `DAPAGLIFLOZIN`, `LINAGLIPTIN`, `VILDAGLIPTIN`, `PIOGLITAZONE`, `ACARBOSE`) | 1 (`Insulin Glargine`) | **12** |
| 6 | Hô hấp | 6 (`PHENYLEPHRINE`, `MONTELUKAST`, `BROMHEXINE`, `ACETYLCYSTEINE`, `AMBROXOL`, `SALBUTAMOL`) | **+3** (`CARBOCISTEINE`, `ERDOSTEINE`, `DEXTROMETHORPHAN`) | 7 (`Budesonide xịt`, `Fluticasone xịt mũi`, `Mometasone xịt mũi`, `Ipratropium khí dung`, `Prednisolone`, `Prednisone`, `Dexamethasone`) | **16** |
| 7 | Tiêu hóa – Gan mật | 10 (`OMEPRAZOLE`, `ESOMEPRAZOLE`, `PANTOPRAZOLE`, `ALUMINIUM_PHOSPHATE`, `SODIUM_ALGINATE`, `DOMPERIDONE`, `DIOSMECTITE`, `BACILLUS_CLAUSII`, `ORESOL`, `LACTULOSE`) | **+10** (`LANSOPRAZOLE`, `RABEPRAZOLE`, `FAMOTIDINE`, `SUCRALFATE`, `TRIMEBUTINE`, `MEBEVERINE`, `ALVERINE`, `LOPERAMIDE`, `URSODEOXYCHOLIC_ACID`, `SILYMARIN`) | 0 | **20** |
| 8 | Dị ứng (& Corticoid đường uống) | 5 (`CHLORPHENIRAMINE`, `FEXOFENADINE`, `CETIRIZINE`, `LORATADINE`, `METHYLPREDNISOLONE`) | **+4** (`DESLORATADINE`, `LEVOCETIRIZINE`, `BILASTINE`, `RUPATADINE`) | 0 | **9** |
| 9 | Thần kinh – Tiền đình | 3 (`GABAPENTIN`, `CINNARIZINE`, `BETAHISTINE`) | **+2** (`PREGABALIN`, `PIRACETAM`) | 1 (`Ginkgo Biloba`) | **6** |
| 10 | Da liễu | 0 | **+1** (`TERBINAFINE` đường uống) | 9 (kem/mỡ/gel bôi ngoài da) | **10** |
| 11 | Vitamin & Khoáng chất | 7 (`CALCIUM`, `IRON_ELEMENTAL`, `MAGNESIUM`, `VITAMIN_D3`, `VITAMIN_B6`, `VITAMIN_C`, `ZINC`) | **+2** (`FOLIC_ACID`, `MECOBALAMIN`) | 1 (`Thiamine / Vitamin B1`) | **10** |
| **Tổng** | **11 nhóm bệnh lý** | **71** | **+61** | **22** | **154** |

---

## 3. Chi tiết 61 hoạt chất & thuốc đường uống đưa vào SQL thêm mới

Mọi giá trị `max_daily_mg` và chống chỉ định đều trích dẫn từ *Dược thư Quốc gia Việt Nam — Bộ Y tế (Ấn bản lần 3, 2022)*. Toàn bộ thuốc dùng chung chỉ ghi vào các cột hiện có trên DB production (`clinic_id, code, brand_name, dosage_form, unit, meal_timing, default_doses_per_day, unit_price, is_global`), **không sửa bảng**.

| Nhóm | Mã hoạt chất | Thuốc đại diện (`code`) | Liều tối đa/ngày (mg) | Chống chỉ định chính | Nguồn |
| :--- | :--- | :--- | :---: | :--- | :--- |
| Giảm đau – Hạ sốt | `NAPROXEN` | Naproxen 500mg (`NAPROXEN_500`) | 1.250 | Loét dạ dày tiến triển, suy gan/thận nặng (ClCr < 30), 3 tháng cuối thai kỳ, hen do NSAID | Dược thư QG VN 2022 |
| Giảm đau – Hạ sốt | `TRAMADOL` | Tramadol 50mg (`TRAMADOL_50`) | 400 | Ngộ độc rượu/TKTW, suy hô hấp nặng, động kinh chưa kiểm soát, IMAO, trẻ < 12 tuổi | Dược thư QG VN 2022 |
| Cơ xương khớp – Gout | `ETORICOXIB` | Arcoxia 90mg (`ARCOXIA_90`) | 120 | Loét tiêu hóa, suy gan/thận nặng, suy tim NYHA II–IV, THA > 140/90, bệnh mạch vành, trẻ < 16 tuổi, thai kỳ/cho bú | Dược thư QG VN 2022 |
| Cơ xương khớp – Gout | `PIROXICAM` | Feldene 20mg (`PIROXICAM_20`) | 20 | Tiền sử loét/xuất huyết tiêu hóa, Crohn/viêm loét đại tràng, hen do NSAID, suy tim/gan/thận nặng, thai kỳ | Dược thư QG VN 2022 |
| Cơ xương khớp – Gout | `TOLPERISONE` | Mydocalm 150mg (`MYDOCALM_150`) | 300 | Nhược cơ nặng, 3 tháng đầu thai kỳ, cho con bú | Dược thư QG VN 2022 |
| Cơ xương khớp – Gout | `METHOCARBAMOL` | Methocarbamol 500mg (`METHOCARBAMOL_500`) | 6.000 | Hôn mê/tiền hôn mê, tổn thương não, nhược cơ | Dược thư QG VN 2022 |
| Cơ xương khớp – Gout | `GLUCOSAMINE` | Glucosamine 1500mg (`GLUCOSAMINE_1500`) | 1.500 | Dị ứng giáp xác/hải sản, thai kỳ/cho con bú, trẻ < 18 tuổi | Dược thư QG VN 2022 |
| Cơ xương khớp – Gout | `DIACEREIN` | Artrodar 50mg (`ARTRODAR_50`) | 100 | Viêm ruột/Crohn, tắc ruột, bệnh gan, trẻ < 15 tuổi, thai kỳ/cho con bú | Dược thư QG VN 2022 |
| Cơ xương khớp – Gout | `FEBUXOSTAT` | Feburic 40mg (`FEBURIC_40`) | 120 | Dùng chung azathioprin/mercaptopurin; thận trọng/tránh bệnh tim thiếu máu cục bộ nặng | Dược thư QG VN 2022 |
| Kháng sinh – Nấm | `CEPHALEXIN` | Cephalexin 500mg (`KEFLEX_500`) | 4.000 | Dị ứng cephalosporin hoặc sốc phản vệ penicillin | Dược thư QG VN 2022 |
| Kháng sinh – Nấm | `CEFADROXIL` | Cefadroxil 500mg (`CEFADROXIL_500`) | 2.000 | Dị ứng cephalosporin; chỉnh liều suy thận | Dược thư QG VN 2022 |
| Kháng sinh – Nấm | `CEFPODOXIME` | Cefpodoxime 200mg (`VANTIN_200`) | 400 | Dị ứng cephalosporin, rối loạn porphyrin | Dược thư QG VN 2022 |
| Kháng sinh – Nấm | `CEFDINIR` | Cefdinir 300mg (`OMNICEF_300`) | 600 *(14 mg/kg trẻ)* | Quá mẫn cephalosporin | Dược thư QG VN 2022 |
| Kháng sinh – Nấm | `LINCOMYCIN` | Lincomycin 500mg (`LINCOCIN_500`) | 2.000 | Quá mẫn lincomycin/clindamycin, viêm màng não, trẻ < 1 tháng | Dược thư QG VN 2022 |
| Kháng sinh – Nấm | `FOSFOMYCIN` | Monurol 3g (`MONUROL_3G`) | 3.000 | Suy thận nặng (ClCr < 10), lọc máu, thường tránh trẻ < 12 tuổi | Dược thư QG VN 2022 |
| Kháng sinh – Nấm | `FLUCONAZOLE` | Fluconazole 150mg (`DIFLUCAN_150`) | 400 | Porphyrin cấp, dùng chung cisaprid/terfenadin/pimozid/quinidin | Dược thư QG VN 2022 |
| Kháng sinh – Nấm | `ITRACONAZOLE` | Itraconazole 100mg (`SPORANOX_100`) | 400 | Suy tim sung huyết (nấm móng/da), thai kỳ, dùng chung simvastatin/midazolam uống | Dược thư QG VN 2022 |
| Tim mạch – HA | `NIFEDIPINE` | Adalat LA 30mg (`ADALAT_LA_30`) | 120 | Sốc tim, hẹp van ĐMC nặng, NMCT cấp < 4 tuần, rifampicin | Dược thư QG VN 2022 |
| Tim mạch – HA | `FELODIPINE` | Plendil 5mg (`PLENDIL_5`) | 20 | Thai kỳ, suy tim mất bù, NMCT cấp, đau thắt ngực không ổn định | Dược thư QG VN 2022 |
| Tim mạch – HA | `LISINOPRIL` | Lisinopril 10mg (`ZESTRIL_10`) | 40 | Phù mạch ACEi, 3 tháng giữa/cuối thai kỳ, aliskiren ở ĐTĐ/suy thận | Dược thư QG VN 2022 |
| Tim mạch – HA | `ENALAPRIL` | Enalapril 5mg (`RENITEC_5`) | 40 | Phù mạch ACEi, 3 tháng giữa/cuối thai kỳ, aliskiren ở ĐTĐ/suy thận nặng | Dược thư QG VN 2022 |
| Tim mạch – HA | `VALSARTAN` | Diovan 80mg (`DIOVAN_80`) | 320 | Suy gan nặng/tắc mật, thai kỳ (3 tháng giữa/cuối), aliskiren | Dược thư QG VN 2022 |
| Tim mạch – HA | `IRBESARTAN` | Aprovel 150mg (`APROVEL_150`) | 300 | Thai kỳ (3 tháng giữa/cuối), aliskiren ở ĐTĐ/suy thận nặng | Dược thư QG VN 2022 |
| Tim mạch – HA | `CANDESARTAN` | Atacand 8mg (`ATACAND_8`) | 32 | Thai kỳ (3 tháng giữa/cuối), suy gan nặng/ứ mật, aliskiren | Dược thư QG VN 2022 |
| Tim mạch – HA | `NEBIVOLOL` | Nebilet 5mg (`NEBILET_5`) | 40 | Suy gan, suy tim cấp, block AV độ 2–3, hen nặng, nhịp < 50 l/p, thai kỳ | Dược thư QG VN 2022 |
| Tim mạch – HA | `CARVEDILOL` | Carvedilol 6.25mg (`DILATREND_6_25`) | 50 | Suy tim mất bù, hen/COPD co thắt, block AV độ 2–3, suy gan nặng | Dược thư QG VN 2022 |
| Tim mạch – HA | `HYDROCHLOROTHIAZIDE` | HCTZ 25mg (`HCTZ_25`) | 50 | Dị ứng sulfonamid, vô niệu, suy thận (ClCr < 30)/gan nặng, gout có triệu chứng | Dược thư QG VN 2022 |
| Tim mạch – HA | `SPIRONOLACTONE` | Spironolactone 25mg (`ALDACTONE_25`) | 100 | Tăng kali máu, suy thận cấp/vô niệu, Addison, eplerenone | Dược thư QG VN 2022 |
| Tim mạch – HA | `INDAPAMIDE` | Natrilix SR 1.5mg (`NATRILIX_SR_1_5`) | 2,5 | Dị ứng sulfonamid, suy thận nặng, bệnh não gan, hạ kali nặng | Dược thư QG VN 2022 |
| Tim mạch – Mỡ máu | `SIMVASTATIN` | Simvastatin 20mg (`ZOCOR_20`) | 40 | Bệnh gan tiến triển, thai kỳ/cho bú, clarithromycin/itraconazole/gemfibrozil | Dược thư QG VN 2022 |
| Tim mạch – Mạch vành | `TRIMETAZIDINE` | Vastarel MR 35mg (`VASTAREL_MR_35`) | 70 | Parkinson/run, suy thận nặng (ClCr < 30), thai kỳ/cho con bú | Dược thư QG VN 2022 |
| Tim mạch – Nhịp tim | `IVABRADINE` | Procoralan 5mg (`PROCORALAN_5`) | 15 | Nhịp nghỉ < 70 l/p, sốc tim, suy gan nặng, ức chế mạnh CYP3A4, thai kỳ | Dược thư QG VN 2022 |
| Tim mạch – Đông máu | `RIVAROXABAN` | Xarelto 20mg (`XARELTO_20`) | 30 *(duy trì 20)* | Đang chảy máu nặng, nguy cơ xuất huyết lớn, xơ gan Child B–C, thai kỳ | Dược thư QG VN 2022 |
| Tiểu đường | `GLIMEPIRIDE` | Amaryl 2mg (`AMARYL_2`) | 8 | ĐTĐ típ 1, hôn mê/nhiễm khuẩn nặng, suy gan/thận nặng, thai kỳ | Dược thư QG VN 2022 |
| Tiểu đường | `DAPAGLIFLOZIN` | Forxiga 10mg (`FORXIGA_10`) | 10 | ĐTĐ típ 1, nhiễm toan ceton, eGFR < 15 | Dược thư QG VN 2022 |
| Tiểu đường | `LINAGLIPTIN` | Trajenta 5mg (`TRAJENTA_5`) | 5 | Quá mẫn linagliptin; không dùng ĐTĐ típ 1/nhiễm toan ceton | Dược thư QG VN 2022 |
| Tiểu đường | `VILDAGLIPTIN` | Galvus 50mg (`GALVUS_50`) | 100 | Suy gan nặng hoặc ALT/AST > 2,5× ULN | Dược thư QG VN 2022 |
| Tiểu đường | `PIOGLITAZONE` | Pioglitazone 15mg (`ACTOS_15`) | 45 | Suy tim NYHA III–IV, bệnh gan tiến triển, ung thư bàng quang | Dược thư QG VN 2022 |
| Tiểu đường | `ACARBOSE` | Glucobay 50mg (`GLUCOBAY_50`) | 300 | Viêm ruột mạn/tắc ruột, eGFR < 25–30, trẻ < 18 tuổi | Dược thư QG VN 2022 |
| Hô hấp | `CARBOCISTEINE` | Carbocisteine 375mg (`RHINATHIOL_375`) | 2.250 | Loét dạ dày–tá tràng đang hoạt động | Dược thư QG VN 2022 |
| Hô hấp | `ERDOSTEINE` | Erdosteine 300mg (`ERDOSTEINE_300`) | 900 | Suy gan/xơ gan nặng, suy thận (ClCr < 25), loét dạ dày, thai kỳ | Dược thư QG VN 2022 |
| Hô hấp | `DEXTROMETHORPHAN` | Dextromethorphan 15mg (`DEXTROMETHORPHAN_15`) | 120 | Trẻ < 2 tuổi, IMAO, ho có nhiều đờm/hen suyễn | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `LANSOPRAZOLE` | Lansoprazole 30mg (`LANZOR_30`) | 60 | Quá mẫn benzimidazole | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `RABEPRAZOLE` | Pariet 20mg (`PARIET_20`) | 40 | Quá mẫn benzimidazole, trẻ < 12 tuổi | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `FAMOTIDINE` | Famotidine 40mg (`FAMOTIDINE_40`) | 40 | Quá mẫn kháng thụ thể H2 | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `SUCRALFATE` | Sucralfate 1g (`SUCRALFATE_1G`) | 8.000 | Quá mẫn sucralfate (lưu ý tách ciprofloxacin ≥ 2h, levothyroxine ≥ 4h) | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `TRIMEBUTINE` | Debridat 100mg (`DEBRIDAT_100`) | 600 | Quá mẫn trimebutine | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `MEBEVERINE` | Duspatalin 135mg (`DUSPATALIN_135`) | 405 | Quá mẫn mebeverine; tránh thai kỳ/cho con bú | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `ALVERINE` | Alverine 60mg (`SPASMAVERINE_40`) | 360 | Tắc ruột, liệt ruột | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `LOPERAMIDE` | Loperamide 2mg (`IMODIUM_2`) | 16 | Trẻ < 12 tuổi, lỵ cấp (sốt/máu), tắc ruột, viêm đại tràng giả mạc | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `URSODEOXYCHOLIC_ACID` | Ursofalk 250mg (`URSO_250`) | 1.000 *(15 mg/kg)* | Sỏi cản quang/vôi hóa, viêm túi mật cấp, túi mật mất chức năng | Dược thư QG VN 2022 |
| Tiêu hóa – Gan mật | `SILYMARIN` | Silymarin 140mg (`LEGALON_140`) | 400 | Quá mẫn cây kế sữa, hôn mê gan, vàng da tắc mật nặng | Dược thư QG VN 2022 |
| Dị ứng | `DESLORATADINE` | Aerius 5mg (`AERIUS_5`) | 5 | Quá mẫn desloratadine/loratadine | Dược thư QG VN 2022 |
| Dị ứng | `LEVOCETIRIZINE` | Xyzal 5mg (`XYZAL_5`) | 5 | Suy thận giai đoạn cuối (ClCr < 10), lọc máu | Dược thư QG VN 2022 |
| Dị ứng | `BILASTINE` | Bilaxten 20mg (`BILAXTEN_20`) | 20 | Quá mẫn, trẻ < 12 tuổi (dạng 20 mg) | Dược thư QG VN 2022 |
| Dị ứng | `RUPATADINE` | Rupafin 10mg (`RUPAFIN_10`) | 10 | Suy gan/thận nặng, trẻ < 12 tuổi, thai kỳ, ức chế mạnh CYP3A4 | Dược thư QG VN 2022 |
| Thần kinh – Tiền đình | `PREGABALIN` | Lyrica 75mg (`LYRICA_75`) | 600 | Quá mẫn pregabalin, trẻ < 18 tuổi | Dược thư QG VN 2022 |
| Thần kinh – Tiền đình | `PIRACETAM` | Piracetam 800mg (`NOOTROPIL_800`) | 4.800 | Suy thận nặng (ClCr < 20), xuất huyết não, múa giật Huntington | Dược thư QG VN 2022 |
| Da liễu đường uống | `TERBINAFINE` | Terbinafine 250mg (`LAMISIL_250`) | 250 | Bệnh gan cấp/mạn, phụ nữ cho con bú | Dược thư QG VN 2022 |
| Vitamin & Khoáng chất | `FOLIC_ACID` | Acid Folic 5mg (`FOLIC_ACID_5`) | 5 | Không dùng đơn độc thiếu máu ác tính (thiếu B12) | Dược thư QG VN 2022 |
| Vitamin & Khoáng chất | `MECOBALAMIN` | Methycobal 500mcg (`METHYCOBAL_500`) | 1,5 | Quá mẫn cobalamin; thận trọng khối u ác tính | Dược thư QG VN 2022 |

**25 cặp tương tác thuốc mới** (kiểm tra 2 chiều, `min_separation_hours` luôn `NOT NULL` = `0` hoặc số giờ):
- **CYP3A4 / Statin (`SEVERE`/`MODERATE`)**: `Simvastatin ↔ Clarithromycin`, `Simvastatin ↔ Itraconazole`, `Simvastatin ↔ Fluconazole`, `Simvastatin ↔ Amlodipine`, `Atorvastatin ↔ Itraconazole`.
- **Tăng kali máu / Phong bế kép RAAS (`SEVERE`)**: `Spironolactone ↔ Enalapril/Lisinopril/Perindopril/Losartan/Valsartan/Irbesartan/Candesartan/Telmisartan`, `Enalapril ↔ Losartan`, `Lisinopril ↔ Valsartan`.
- **Chống đông (`SEVERE`/`MODERATE`)**: `Rivaroxaban ↔ Itraconazole`, `Rivaroxaban ↔ Clarithromycin`, `Rivaroxaban ↔ Fluconazole`, `Rivaroxaban ↔ Warfarin`.
- **Tách giờ hấp thu (`MODERATE`)**: `Sucralfate ↔ Ciprofloxacin` (≥ 2h), `Sucralfate ↔ Levothyroxine` (≥ 4h), `Ciprofloxacin ↔ Levothyroxine` (≥ 6h).
- **Tim mạch & QT (`SEVERE`)**: `Ivabradine ↔ Itraconazole`, `Ivabradine ↔ Clarithromycin`, `Rupatadine ↔ Clarithromycin`.

---

## 4. Danh sách 22 hoạt chất CHƯA ĐƯA VÀO SQL (để riêng theo quy tắc)

Các hoạt chất sau **chưa đưa vào file SQL** vì không khớp trực tiếp ràng buộc `active_ingredients.max_daily_mg NOT NULL` (đơn vị `mg/ngày` đường uống) của schema hiện tại mà không sửa cấu trúc DB, hoặc cần dược sĩ chốt trần ngoại trú riêng:

| Nhóm | Hoạt chất / Chế phẩm | Lý do chưa đưa vào SQL |
| :--- | :--- | :--- |
| Da liễu bôi ngoài da (9) | `Ketoconazole kem 2%`, `Clotrimazole kem 1%`, `Mupirocin mỡ 2%`, `Acid Fusidic kem 2%`, `Betamethasone dipropionate bôi da`, `Clobetasol propionate bôi da`, `Hydrocortisone acetate kem 1%`, `Adapalene gel 0,1%`, `Permethrin kem 5%` | Dạng bôi ngoài da, không quy đổi được sang `max_daily_mg` đường uống mà không đổi cấu trúc bảng. |
| Hô hấp xịt/khí dung (4) | `Budesonide khí dung/xịt`, `Fluticasone propionate xịt mũi`, `Mometasone furoate xịt mũi`, `Ipratropium bromide khí dung` | Liều tính theo `mcg/nhát xịt` hoặc ống khí dung, cần trường đơn vị riêng thay vì `mg` viên uống. |
| Đơn vị IU (3) | `Spiramycin`, `Nystatin`, `Insulin Glargine` | *Dược thư* tính liều theo đơn vị quốc tế `IU` (triệu IU/ngày hoặc IU tiêm dưới da), không phải `mg`. |
| Trần liều biến thiên / cần dược sĩ chốt (6) | `Prednisolone`, `Prednisone`, `Dexamethasone`, `Nefopam`, `Thiamine (Vitamin B1)`, `Ginkgo Biloba` | Corticoid toàn thân không có 1 trần duy nhất cho mọi bệnh; `Nefopam` đường uống dao động 90–270 mg tùy chế phẩm; `Thiamine` đường uống không có trần cố định trong Dược thư; `Ginkgo Biloba` phân loại khác nhau (thuốc dược liệu vs TPBVSK) theo số đăng ký. |

---

## 5. Lưu ý trước khi chạy SQL

1. **Không tự động áp dụng quy tắc thai kỳ/gan/thận mới vào `safety-engine.ts`**: các hoạt chất mới sẽ tự động được kiểm tra dị ứng, trùng hoạt chất, quá liều theo `max_daily_mg`, và **25 cặp tương tác mới**; muốn mở rộng danh sách chống chỉ định thai kỳ/gan/thận cứng cho các hoạt chất mới cần cập nhật riêng sau khi được duyệt sửa `safety-engine.ts`.
2. **Duyệt trước trên Supabase thử nghiệm**, sau đó mới chạy file SQL trên production và xác nhận số lượng bằng câu `SELECT count(*)`.
