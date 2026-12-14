/** Phép tính tiền: luôn bigint VND, không bao giờ float. */

export const ZERO = 0n;

export function sum(values: Iterable<bigint>): bigint {
  let total = 0n;
  for (const v of values) total += v;
  return total;
}

export function clampPositive(v: bigint): bigint {
  return v > 0n ? v : 0n;
}

export function abs(v: bigint): bigint {
  return v < 0n ? -v : v;
}

/**
 * Làm tròn tới bội số gần nhất (nửa lên cho số dương, nửa xuống cho số âm).
 * `roundTo(204_120_000n, 100_000n) === 204_100_000n`
 */
export function roundTo(value: bigint, unit: bigint): bigint {
  if (unit <= 0n) return value;
  const half = unit / 2n;
  if (value >= 0n) return ((value + half) / unit) * unit;
  return -(((-value + half) / unit) * unit);
}

/** Thêm % dự phòng: `withContingency(274_000_000n, 5) === 287_700_000n` */
export function withContingency(value: bigint, pct: number): bigint {
  const scaled = BigInt(Math.round(pct * 100)); // 5 → 500, cho phép 2,5%
  return (value * (10_000n + scaled)) / 10_000n;
}

/** Tỷ lệ dạng số thực để hiển thị %, trả null khi mẫu = 0. */
export function ratio(part: bigint, whole: bigint): number | null {
  if (whole === 0n) return null;
  return Number(part) / Number(whole);
}

/** Chuyển sang number an toàn cho DTO gửi xuống client (VND luôn < 2^53). */
export function toNum(v: bigint | null): number | null {
  return v === null ? null : Number(v);
}
