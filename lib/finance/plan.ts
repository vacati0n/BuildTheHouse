import { tokenizeVi } from "../keywords";
import { fold } from "../text";
import type { FinIndex } from "./index-snapshot";
import { roundTo, withContingency } from "./money";
import { PHASE_LABEL, type FinPlanLine, type PlanPhase } from "./types";

/** Mục 5.5 & 5.6 — kế hoạch mua và chống tính trùng. */

const ROUND_UNIT = 100_000n; // làm tròn tới 100.000 ₫ (round(..., -5))
export const PHASE_ORDER: PlanPhase[] = ["NOW", "INSTALL", "MOVE_IN"];

export interface PlanLineStats {
  line: FinPlanLine;
  mid: bigint;
  saving: bigint;
  /** Tổng chi thực tế đã gắn vào dòng kế hoạch này. */
  spent: bigint;
  linkedExpenseCount: number;
  /** Còn nằm trong dự báo? Chỉ dòng TODO mới được cộng. */
  counted: boolean;
}

export interface PhaseStats {
  phase: PlanPhase;
  label: string;
  lines: PlanLineStats[];
  midRaw: bigint;
  savingRaw: bigint;
  /** Đã kèm % dự phòng và làm tròn. */
  mid: bigint;
  saving: bigint;
}

export interface PlanTotals {
  phases: PhaseStats[];
  /** Σ qty × priceMid của các dòng TODO, chưa dự phòng. */
  midRaw: bigint;
  savingRaw: bigint;
  /** planRemainMid / planRemainSaving của mục 5.5. */
  mid: bigint;
  saving: bigint;
  contingencyPct: number;
  todoCount: number;
  doneCount: number;
  deferredCount: number;
}

export function planLineStats(idx: FinIndex, line: FinPlanLine): PlanLineStats {
  const qty = BigInt(Math.max(0, Math.round(line.qty)));
  const linked = idx.expensesByPlanLine.get(line.id) ?? [];
  let spent = 0n;
  for (const e of linked) {
    if (e.amount !== null && e.status === "PAID") spent += e.amount;
  }
  return {
    line,
    mid: qty * line.priceMid,
    saving: qty * line.priceSaving,
    spent,
    linkedExpenseCount: linked.length,
    counted: line.status === "TODO",
  };
}

export function planTotals(idx: FinIndex): PlanTotals {
  const pct = idx.snap.project.contingencyPct;
  const byPhase = new Map<PlanPhase, PlanLineStats[]>();
  for (const p of PHASE_ORDER) byPhase.set(p, []);

  let todoCount = 0;
  let doneCount = 0;
  let deferredCount = 0;

  for (const line of idx.snap.planLines) {
    const stats = planLineStats(idx, line);
    byPhase.get(line.phase)?.push(stats);
    if (line.status === "TODO") todoCount += 1;
    else if (line.status === "DONE") doneCount += 1;
    else deferredCount += 1;
  }

  const phases: PhaseStats[] = PHASE_ORDER.map((phase) => {
    const lines = (byPhase.get(phase) ?? []).sort(
      (a, b) => a.line.sortOrder - b.line.sortOrder,
    );
    let midRaw = 0n;
    let savingRaw = 0n;
    for (const l of lines) {
      if (!l.counted) continue;
      midRaw += l.mid;
      savingRaw += l.saving;
    }
    return {
      phase,
      label: PHASE_LABEL[phase],
      lines,
      midRaw,
      savingRaw,
      mid: roundTo(withContingency(midRaw, pct), ROUND_UNIT),
      saving: roundTo(withContingency(savingRaw, pct), ROUND_UNIT),
    };
  });

  let midRaw = 0n;
  let savingRaw = 0n;
  for (const p of phases) {
    midRaw += p.midRaw;
    savingRaw += p.savingRaw;
  }

  return {
    phases,
    midRaw,
    savingRaw,
    mid: roundTo(withContingency(midRaw, pct), ROUND_UNIT),
    saving: roundTo(withContingency(savingRaw, pct), ROUND_UNIT),
    contingencyPct: pct,
    todoCount,
    doneCount,
    deferredCount,
  };
}

/**
 * Mục 5.6 — gợi ý dòng kế hoạch TODO khớp với một khoản chi vừa nhập.
 *
 * Gợi ý sai nguy hiểm hơn là không gợi ý: người dùng bấm "đã mua" cho nhầm dòng
 * thì một món vẫn phải mua lại biến mất khỏi dự báo. Vì vậy luật khớp phải chặt:
 *
 * - Bỏ các từ chung ("phòng", "cửa", "bộ"…) trước khi so, nếu không thì
 *   "đèn ốp trần phòng khách" sẽ khớp "Rèm cửa 2 lớp (4 PN + phòng khách)".
 * - Phải trùng ÍT NHẤT HAI từ có nghĩa, hoặc trùng một từ nhưng cùng hạng mục.
 * - Số từ trùng phải chiếm ít nhất 40% số từ có nghĩa của dòng kế hoạch, để
 *   "sơn chống thấm" không khớp "Máy nước nóng NLMT 180L (Sơn Hà / Đại Thành)"
 *   chỉ vì có chữ "sơn".
 */
export function suggestPlanLines(
  idx: FinIndex,
  input: { description: string; itemId: string | null },
  limit = 3,
): { line: FinPlanLine; score: number }[] {
  const words = new Set(contentWords(input.description));
  if (words.size === 0) return [];

  const out: { line: FinPlanLine; score: number }[] = [];

  for (const line of idx.snap.planLines) {
    if (line.status !== "TODO") continue;

    const lineWords = contentWords(line.name);
    if (lineWords.length === 0) continue;

    const shared = lineWords.filter((w) => words.has(w));
    const unique = new Set(shared).size;
    if (unique === 0) continue;

    const sameItem = input.itemId !== null && line.itemId === input.itemId;
    if (unique < 2 && !sameItem) continue;

    const coverage = unique / new Set(lineWords).size;
    if (coverage < 0.4 && !sameItem) continue;

    out.push({ line, score: (sameItem ? 3 : 0) + unique * 2 });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Từ có nghĩa: bỏ dấu, bỏ từ chung, bỏ từ quá ngắn.
 * Dùng chung bộ từ chung với lib/keywords.ts để hai nơi đoán giống nhau.
 */
function contentWords(s: string): string[] {
  return tokenizeVi(fold(s)).filter((w) => w.length >= 3);
}
