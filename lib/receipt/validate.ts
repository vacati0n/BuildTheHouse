import { ALLOWED_MIME, type ReceiptMime } from "./types";

/**
 * Kiểm ảnh trước khi gửi đi.
 *
 * Ảnh do người dùng tải lên là dữ liệu không tin được. Hai chỗ phải chặn:
 *
 * 1. **Dung lượng.** API nhận tối đa 10 MB cho mỗi ảnh *sau khi mã base64*, mà
 *    base64 phình lên 4/3. Trần ở đây là 5 MB byte thật (≈ 6,7 MB base64) —
 *    còn dư chỗ, và ảnh chụp màn hình điện thoại hiếm khi quá 3 MB.
 * 2. **Kiểu tệp.** Trình duyệt khai kiểu gì cũng được, nên đừng tin dòng khai
 *    đó: `sniffMime` đọc mấy byte đầu và kiểu thật mới là kiểu được gửi lên.
 *    Tệp khai là PNG mà bên trong là thứ khác thì dừng ngay tại đây.
 */

/** 5 MB byte thật. */
export const MAX_BYTES = 5 * 1024 * 1024;

export type CheckResult = { ok: true } | { ok: false; error: string };

function human(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Kiểm phần nhìn thấy trước khi đọc tệp — chạy được ở cả client lẫn server, để
 * ảnh quá khổ bị chặn ngay trên máy chủ nhà, không phải đi một vòng mạng.
 */
export function checkUpload(file: { type: string; size: number }): CheckResult {
  if (file.size === 0) return { ok: false, error: "Tệp rỗng, chọn lại ảnh nhé." };
  if (file.size > MAX_BYTES) {
    return {
      ok: false,
      error: `Ảnh ${human(file.size)}, quá ${human(MAX_BYTES)}. Chụp lại nhỏ hơn hoặc cắt bớt giúp nhé.`,
    };
  }
  if (!(ALLOWED_MIME as readonly string[]).includes(file.type)) {
    return { ok: false, error: "Chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF." };
  }
  return { ok: true };
}

/** Đọc kiểu thật từ mấy byte đầu. null nghĩa là không nhận ra → từ chối. */
export function sniffMime(bytes: Uint8Array): ReceiptMime | null {
  const at = (i: number) => bytes[i] ?? -1;

  // JPEG: FF D8 FF
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => at(i) === b)) return "image/png";

  // GIF: "GIF87a" hoặc "GIF89a"
  if (at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x38) return "image/gif";

  // WEBP: "RIFF" …4 byte độ dài… "WEBP"
  const riff = [0x52, 0x49, 0x46, 0x46];
  const webp = [0x57, 0x45, 0x42, 0x50];
  if (riff.every((b, i) => at(i) === b) && webp.every((b, i) => at(8 + i) === b)) {
    return "image/webp";
  }

  return null;
}

/**
 * Chốt chặn cuối trước khi gửi: dung lượng, kiểu thật, và kiểu thật phải khớp
 * với kiểu trình duyệt khai.
 *
 * Vì sao đòi khớp chứ không lặng lẽ dùng kiểu thật: hai bên lệch nhau nghĩa là
 * có chuyện bất thường, mà biên lai thì không phải chỗ để đoán già đoán non.
 */
export function checkBytes(bytes: Uint8Array, declaredType: string): CheckResult {
  if (bytes.byteLength === 0) return { ok: false, error: "Tệp rỗng, chọn lại ảnh nhé." };
  if (bytes.byteLength > MAX_BYTES) {
    return {
      ok: false,
      error: `Ảnh ${human(bytes.byteLength)}, quá ${human(MAX_BYTES)}. Chụp lại nhỏ hơn giúp nhé.`,
    };
  }
  const real = sniffMime(bytes);
  if (real === null) return { ok: false, error: "Tệp này không phải ảnh JPG, PNG, WEBP hay GIF." };
  if (real !== declaredType) {
    return { ok: false, error: "Đuôi tệp không khớp với nội dung bên trong — không gửi đi." };
  }
  return { ok: true };
}
