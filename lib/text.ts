/**
 * Chuẩn hoá văn bản tiếng Việt.
 *
 * Dữ liệu từ Excel / JSON có thể ở dạng tổ hợp (NFD: "a" + dấu) trong khi mã nguồn
 * dùng dạng dựng sẵn (NFC). Hai chuỗi trông y hệt nhau nhưng `===` lại khác nhau.
 * Mọi văn bản đi vào hệ thống phải qua `nfc()` trước.
 */
export function nfc(s: string): string {
  return s.normalize("NFC");
}

export function nfcOrNull(s: string | null | undefined): string | null {
  return s === null || s === undefined ? null : s.normalize("NFC");
}

/** Bỏ dấu + về chữ thường, để tìm kiếm "son" ra "sơn". */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

/** So khớp không phân biệt dấu/hoa thường. */
export function matches(haystack: string, needle: string): boolean {
  if (!needle.trim()) return true;
  return fold(haystack).includes(fold(needle));
}
