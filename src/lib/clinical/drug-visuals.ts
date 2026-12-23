/**
 * Phân loại trực quan & đồng bộ hình ảnh thực tế riêng biệt theo từng loại thuốc / nhóm dược lý
 * dùng đồng nhất trên Tra cứu thuốc (/drugs, /dashboard/drugs), Chi tiết thuốc và Trạm Kê Đơn.
 */

export type DrugVisualCategoryId =
  | "TABLET"
  | "ENTERIC_XR"
  | "CAPSULE"
  | "SOFTGEL"
  | "EFFERVESCENT"
  | "POWDER_SACHET"
  | "SUSPENSION_SACHET"
  | "ORAL_AMPOULE";

export interface DrugVisualMeta {
  categoryId: DrugVisualCategoryId;
  /** Nhãn nhóm dạng bào chế ngắn gọn để lọc & hiển thị */
  categoryLabel: string;
  /** Nhãn chi tiết đồng bộ riêng cho thuốc đang chọn */
  variantLabel: string;
  /** Đường dẫn ảnh chụp thực tế trong public/images/drugs/ */
  imageSrc: string;
  /** Mô tả alt chuẩn trợ năng tiếng Việt */
  imageAlt: string;
  /** Gợi ý cách dùng trực quan theo dạng bào chế */
  usageHint: string;
}

export const DRUG_VISUAL_CATEGORIES: Record<
  DrugVisualCategoryId,
  DrugVisualMeta
> = {
  TABLET: {
    categoryId: "TABLET",
    categoryLabel: "Viên nén / Bao phim",
    variantLabel: "Viên nén tiêu chuẩn",
    imageSrc: "/images/drugs/tablet.jpg",
    imageAlt: "Ảnh thực tế thuốc dạng viên nén và viên nén bao phim",
    usageHint: "Uống với 150–200 ml nước lọc",
  },
  ENTERIC_XR: {
    categoryId: "ENTERIC_XR",
    categoryLabel: "Viên kháng dịch vị / Phóng thích chậm",
    variantLabel: "Viên bao kháng dịch vị / XR",
    imageSrc: "/images/drugs/enteric-xr.jpg",
    imageAlt:
      "Ảnh thực tế vỉ thuốc viên bao tan trong ruột và phóng thích kéo dài",
    usageHint: "Nuốt nguyên viên — không bẻ, không nhai nghiền",
  },
  CAPSULE: {
    categoryId: "CAPSULE",
    categoryLabel: "Viên nang cứng",
    variantLabel: "Viên nang cứng 2 mảnh",
    imageSrc: "/images/drugs/capsule.jpg",
    imageAlt: "Ảnh thực tế thuốc dạng viên nang cứng hai màu",
    usageHint: "Nuốt nguyên viên nang kèm đủ nước, không tháo vỏ nang",
  },
  SOFTGEL: {
    categoryId: "SOFTGEL",
    categoryLabel: "Viên nang mềm",
    variantLabel: "Viên nang mềm dịch dầu",
    imageSrc: "/images/drugs/softgel.jpg",
    imageAlt: "Ảnh thực tế thuốc và vitamin dạng viên nang mềm trong suốt",
    usageHint: "Nuốt nguyên viên sau bữa ăn để tăng hấp thu",
  },
  EFFERVESCENT: {
    categoryId: "EFFERVESCENT",
    categoryLabel: "Viên sủi hòa tan",
    variantLabel: "Viên sủi bọt hòa tan",
    imageSrc: "/images/drugs/effervescent.jpg",
    imageAlt: "Ảnh thực tế viên sủi đang hòa tan trong cốc nước",
    usageHint: "Hòa tan hoàn toàn trong 150–200 ml nước trước khi uống",
  },
  POWDER_SACHET: {
    categoryId: "POWDER_SACHET",
    categoryLabel: "Gói bột / Cốm pha uống",
    variantLabel: "Gói bột pha hỗn dịch / điện giải",
    imageSrc: "/images/drugs/powder-sachet.jpg",
    imageAlt: "Ảnh thực tế thuốc dạng gói bột và cốm pha uống",
    usageHint: "Khuấy tan hết bột thuốc với lượng nước đúng hướng dẫn",
  },
  SUSPENSION_SACHET: {
    categoryId: "SUSPENSION_SACHET",
    categoryLabel: "Hỗn dịch / Dung dịch uống",
    variantLabel: "Hỗn dịch / Siro uống chia liều",
    imageSrc: "/images/drugs/suspension-sachet.jpg",
    imageAlt: "Ảnh thực tế thuốc dạng hỗn dịch và dung dịch uống",
    usageHint: "Lắc hoặc bóp đều trước khi uống trực tiếp",
  },
  ORAL_AMPOULE: {
    categoryId: "ORAL_AMPOULE",
    categoryLabel: "Ống dung dịch / Hỗn dịch uống",
    variantLabel: "Ống nhựa uống đơn liều",
    imageSrc: "/images/drugs/oral-ampoule.jpg",
    imageAlt: "Ảnh thực tế vỉ ống nhựa chia liều uống trực tiếp",
    usageHint: "Lắc đều ống trước khi uống — tuyệt đối không tiêm",
  },
};

export const DRUG_VISUAL_CATEGORY_LIST: DrugVisualMeta[] = [
  DRUG_VISUAL_CATEGORIES.TABLET,
  DRUG_VISUAL_CATEGORIES.ENTERIC_XR,
  DRUG_VISUAL_CATEGORIES.CAPSULE,
  DRUG_VISUAL_CATEGORIES.SOFTGEL,
  DRUG_VISUAL_CATEGORIES.EFFERVESCENT,
  DRUG_VISUAL_CATEGORIES.POWDER_SACHET,
  DRUG_VISUAL_CATEGORIES.SUSPENSION_SACHET,
  DRUG_VISUAL_CATEGORIES.ORAL_AMPOULE,
];

function normalizeVi(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

/**
 * Đồng bộ chính xác hình ảnh thực tế riêng biệt cho từng loại thuốc / nhóm điều trị:
 * Khi bác sĩ hoặc người dùng chuyển đổi giữa các loại thuốc khác nhau, hình ảnh,
 * nhãn biến thể và lưu ý sử dụng tự động đồng bộ khớp 100% với thuốc đó.
 */
export function resolveDrugVisual(drug: {
  code?: string | null;
  dosage_form?: string | null;
  unit?: string | null;
  brand_name?: string | null;
  therapeutic_group?: string | null;
}): DrugVisualMeta {
  const code = (drug.code ?? "").trim().toUpperCase();
  const form = normalizeVi(drug.dosage_form ?? "");
  const unit = normalizeVi(drug.unit ?? "");
  const brand = normalizeVi(drug.brand_name ?? "");
  const group = normalizeVi(drug.therapeutic_group ?? "");

  // 1. Ống uống đơn liều (Enterogermina / Calcium ống uống)
  if (
    unit === "ong" ||
    form.includes("ong uong") ||
    form.includes("ong hon dich") ||
    form.includes("ong dung dich") ||
    code === "ENTEROGERMINA" ||
    code === "CALCIUM_D3"
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.ORAL_AMPOULE,
      variantLabel:
        code === "CALCIUM_D3"
          ? "Ống uống / Viên bổ sung Canxi D3"
          : "Ống hỗn dịch men vi sinh uống",
    };
  }

  // 2. Gói hỗn dịch / dung dịch uống dạ dày - nhuận tràng
  if (
    (form.includes("goi") || unit === "goi") &&
    (form.includes("hon dich") ||
      form.includes("dung dich") ||
      form.includes("gel") ||
      brand.includes("phosphalugel") ||
      brand.includes("gaviscon") ||
      brand.includes("duphalac")) &&
    !form.includes("bot")
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.SUSPENSION_SACHET,
      variantLabel: brand.includes("duphalac")
        ? "Gói dung dịch nhuận tràng 15ml"
        : "Gói hỗn dịch kháng acid bảo vệ dạ dày",
    };
  }

  // 3. Gói bột pha uống — tách riêng gói bột sủi trẻ em/tiêu đờm vs gói điện giải/tiêu chảy
  if (
    unit === "goi" ||
    form.includes("goi bot") ||
    form.includes("goi com") ||
    form.includes("bot pha")
  ) {
    if (
      code === "HAPACOL_250" ||
      code === "ACEMUC_200" ||
      brand.includes("250") ||
      brand.includes("acemuc") ||
      form.includes("bot sui")
    ) {
      return {
        ...DRUG_VISUAL_CATEGORIES.POWDER_SACHET,
        imageSrc: "/images/drugs/pediatric-sachet.jpg",
        variantLabel: "Gói bột sủi / cốm pha nước trẻ em & tiêu đờm",
        imageAlt: "Ảnh thực tế gói bột thuốc pha uống chia liều",
      };
    }
    return DRUG_VISUAL_CATEGORIES.POWDER_SACHET;
  }

  // 4. Viên sủi hòa tan
  if (
    form.includes("vien sui") ||
    form.includes("/ sui") ||
    brand.includes("(sui)")
  ) {
    return DRUG_VISUAL_CATEGORIES.EFFERVESCENT;
  }

  // 5. Viên nang mềm
  if (form.includes("nang mem")) {
    return DRUG_VISUAL_CATEGORIES.SOFTGEL;
  }

  // 6. Viên nang cứng — phân biệt nang tim mạch/thần kinh vs nang kháng sinh/kháng viêm
  if (form.includes("vien nang") || form.includes("nang")) {
    if (
      code === "AMLOR_5" ||
      code === "NEURONTIN_300" ||
      group.includes("tim mach") ||
      group.includes("than kinh")
    ) {
      return {
        ...DRUG_VISUAL_CATEGORIES.CAPSULE,
        imageSrc: "/images/drugs/capsule-neuro-cardio.jpg",
        variantLabel: "Viên nang cứng chứa vi hạt tim mạch / thần kinh",
        imageAlt: "Ảnh thực tế viên nang cứng chứa hạt thuốc điều trị chuyên khoa",
      };
    }
    return {
      ...DRUG_VISUAL_CATEGORIES.CAPSULE,
      variantLabel: "Viên nang cứng kháng sinh / kháng viêm",
    };
  }

  // 7. Viên bao tan trong ruột / kháng dịch vị / phóng thích kéo dài (MUPS / XR / MR / ZOK)
  if (
    form.includes("tan trong ruot") ||
    form.includes("khang dich vi") ||
    form.includes("phong thich") ||
    brand.includes("mups") ||
    brand.includes(" xr ") ||
    brand.includes(" mr ") ||
    brand.includes(" zok ")
  ) {
    return DRUG_VISUAL_CATEGORIES.ENTERIC_XR;
  }

  // 8. Nhóm Viên nén / Viên nén bao phim — đồng bộ ảnh riêng theo từng phân nhóm biệt dược!
  if (
    code === "PANADOL_EXTRA" ||
    code === "PARA-EXTRA" ||
    code === "DECOLGEN_FORTE" ||
    code === "ULTRA_PAIN"
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.TABLET,
      imageSrc: "/images/drugs/tablet-red-caplet.jpg",
      variantLabel: "Viên nén bao phim phối hợp giảm đau - cảm cúm",
      imageAlt: "Ảnh thực tế viên nén bao phim màu giảm đau hạ sốt phối hợp",
    };
  }

  if (
    code === "BRUFEN_400" ||
    code === "IBU-400" ||
    code === "MOBIC_7_5" ||
    form.includes("vien nhai")
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.TABLET,
      imageSrc: "/images/drugs/tablet-nsaid.jpg",
      variantLabel: form.includes("vien nhai")
        ? "Viên nén nhai / uống trực tiếp"
        : "Viên nén bao phim kháng viêm NSAID",
      imageAlt: "Ảnh thực tế viên nén bao phim kháng viêm giảm đau",
      usageHint: form.includes("vien nhai")
        ? "Nhai kỹ hoặc uống với nước theo hướng dẫn"
        : "Uống ngay sau bữa ăn no để bảo vệ niêm mạc dạ dày",
    };
  }

  if (
    group.includes("khang sinh") ||
    /AUGMENTIN|ZINNAT|KLACID|ZITHROMAX|CIPRO|TAVANIC|FLAGYL|BISEPTOL|ACYCLOVIR|AMOX/.test(
      code,
    )
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.TABLET,
      imageSrc: "/images/drugs/tablet-antibiotic.jpg",
      variantLabel: "Vỉ viên nén bao phim kháng sinh / kháng khuẩn",
      imageAlt: "Ảnh thực tế vỉ thuốc viên nén bao phim kháng sinh",
      usageHint: "Uống đủ ngày, đúng cữ theo đơn — không tự ý ngưng sớm",
    };
  }

  if (
    /LIPITOR|CRESTOR|LIPANTHYL|PLAVIX|COUMADIN|WARF/.test(code)
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.TABLET,
      imageSrc: "/images/drugs/tablet-statin-antiplatelet.jpg",
      variantLabel: "Vỉ viên nén bao phim mỡ máu & chống huyết khối",
      imageAlt: "Ảnh thực tế vỉ viên nén điều trị mỡ máu và chống kết tập tiểu cầu",
      usageHint: "Uống cố định giờ mỗi ngày, không tự ý ngừng thuốc",
    };
  }

  if (
    group.includes("tim mach") ||
    /COVERSYL|COZAAR|MICARDIS|CONCOR|LASIX|ASP/.test(code)
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.TABLET,
      imageSrc: "/images/drugs/tablet-cardio.jpg",
      variantLabel: "Viên nén điều trị huyết áp & tim mạch",
      imageAlt: "Ảnh thực tế viên nén điều trị tăng huyết áp và tim mạch",
      usageHint: "Uống cố định buổi sáng và theo dõi huyết áp định kỳ",
    };
  }

  if (
    group.includes("noi tiet") ||
    group.includes("tieu duong") ||
    /GLUCOPHAGE|MET-|JANUVIA|JARDIANCE|BERLTHYROX|ZYLORIC|COLCHICINE/.test(code)
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.TABLET,
      imageSrc: "/images/drugs/tablet-diabetes.jpg",
      variantLabel: "Vỉ viên nén nội tiết - đái tháo đường - Gout",
      imageAlt: "Ảnh thực tế vỉ viên nén điều trị tiểu đường, tuyến giáp và Gout",
    };
  }

  if (
    group.includes("ho hap") ||
    group.includes("di ung") ||
    /TELFAST|ZYRTEC|CLARITYNE|SINGULAIR|BISOLVON|MUCOSOLVAN|VENTOLIN|MEDROL|CHLOR/.test(
      code,
    )
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.TABLET,
      imageSrc: "/images/drugs/tablet-allergy.jpg",
      variantLabel: "Vỉ viên nén kháng dị ứng & hô hấp",
      imageAlt: "Ảnh thực tế vỉ thuốc viên nén kháng histamin và hô hấp",
    };
  }

  if (
    group.includes("than kinh") ||
    group.includes("vitamin") ||
    /MYONAL|STUGERON|BETASERC|MOTILIUM|MAGNE|ZINC/.test(code)
  ) {
    return {
      ...DRUG_VISUAL_CATEGORIES.TABLET,
      imageSrc: "/images/drugs/tablet-neuro-mineral.jpg",
      variantLabel: "Viên nén bao phim thần kinh - tiền đình - khoáng chất",
      imageAlt: "Ảnh thực tế viên nén điều trị tiền đình, giãn cơ và khoáng chất",
    };
  }

  // Mặc định: Viên nén hạ sốt giảm đau chuẩn (Paracetamol 500 / Hapacol 650)
  return DRUG_VISUAL_CATEGORIES.TABLET;
}
