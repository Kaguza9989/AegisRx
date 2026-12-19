import type { Patient } from "@/lib/types";

/** Chuẩn hóa chuỗi tiếng Việt (bỏ dấu & chuyển đ/Đ -> d) để tìm kiếm hoặc đối chiếu trùng. */
export function normalizeVietnameseSearch(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeDigits(text: string | null | undefined): string {
  return (text ?? "").replace(/\D/g, "");
}

function patientIdentityKey(p: Pick<Patient, "full_name" | "birth_year" | "phone">): string {
  const normName = normalizeVietnameseSearch(p.full_name);
  const yearPart = p.birth_year ? String(p.birth_year) : "";
  const phonePart = normalizeDigits(p.phone);
  return `${normName}|${yearPart}|${phonePart}`;
}

function patientRichnessScore(p: Patient): number {
  const allergyScore = Array.isArray(p.allergies) ? p.allergies.length * 4 : 0;
  const noteScore = p.notes && p.notes.trim().length > 0 ? 2 : 0;
  const phoneScore = normalizeDigits(p.phone).length >= 8 ? 1 : 0;
  return allergyScore + noteScore + phoneScore;
}

/**
 * Lọc chống trùng bệnh nhân ở tầng hiển thị khi dữ liệu cũ đã lỡ bị nhân bản.
 * Giữ lại bản ghi gốc (tạo sớm nhất / có đầy đủ dị ứng và ghi chú nhất) nhưng bảo toàn thứ tự hiển thị.
 */
export function deduplicatePatients<T extends Patient>(patients: T[]): T[] {
  const chosenByKey = new Map<string, T>();

  for (const p of patients) {
    const key = patientIdentityKey(p);
    const existing = chosenByKey.get(key);
    if (!existing) {
      chosenByKey.set(key, p);
      continue;
    }

    const existingScore = patientRichnessScore(existing);
    const currentScore = patientRichnessScore(p);
    if (currentScore > existingScore) {
      chosenByKey.set(key, p);
    } else if (
      currentScore === existingScore &&
      Date.parse(p.created_at) < Date.parse(existing.created_at)
    ) {
      // Ưu tiên bản ghi gốc (tạo sớm hơn) vì thường đang gắn với đơn thuốc cũ
      chosenByKey.set(key, p);
    }
  }

  const seenKeys = new Set<string>();
  const result: T[] = [];
  for (const p of patients) {
    const key = patientIdentityKey(p);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    result.push(chosenByKey.get(key) ?? p);
  }
  return result;
}
