/** Tách từ khoá tiếng Việt để đoán hạng mục (dùng chung cho seed và Nhập nhanh). */

const STOP_WORDS = new Set([
  "và","các","của","cho","đợt","lần","cái","bộ","gói","lô","tiền","chi","mua","thanh","toán",
  "chưa","đã","còn","với","theo","trong","ngoài","về","từ","này","kia","đó","một","hai","ba",
  "thêm","nữa","nhỏ","lớn","phần","số","là","ở","tại","khi","nếu","thì","mà","hay","hoặc",
  "vận","chuyển","tạm","tính","ứng","giai","đoạn","phát","sinh","nhà","công","trình","thợ",
]);

export function tokenizeVi(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !STOP_WORDS.has(w));
}

/** Cụm 1 và 2 từ, để "ổ cắm" hay "keo dán" thành một từ khoá. */
export function keyphrases(text: string): string[] {
  const words = tokenizeVi(text);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (w.length >= 3) out.push(w);
    const nxt = words[i + 1];
    if (nxt) out.push(`${w} ${nxt}`);
  }
  return [...new Set(out)];
}
