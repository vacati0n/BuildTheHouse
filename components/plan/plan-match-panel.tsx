"use client";

import { useEffect, useState } from "react";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { formatVnd } from "@/lib/format";
import { linkExpenseToPlanLine, suggestPlanForExpenses, type PlanSuggestion } from "@/lib/actions/plan";

/**
 * Mục 5.6 — chống tính trùng.
 * Sau khi nhập khoản chi, hỏi xem khoản đó có phải là món trong Kế hoạch mua
 * không. Nếu đúng, dòng kế hoạch chuyển sang "đã mua" và không còn được cộng
 * vào dự báo, nên số tiền chỉ được đếm một lần.
 */
export function PlanMatchPanel({
  expenseIds,
  onDone,
}: {
  expenseIds: string[];
  onDone: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<PlanSuggestion[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const { pending, error, run } = useAction();

  useEffect(() => {
    let alive = true;
    void (async () => {
      const res = await suggestPlanForExpenses(expenseIds);
      if (!alive) return;
      const list = res.ok ? (res.data ?? []) : [];
      setItems(list);
      setPicked(new Set(list.map((s) => s.expenseId)));
      setLoading(false);
      if (list.length === 0) onDone();
    })();
    return () => {
      alive = false;
    };
    // Chỉ chạy một lần cho mỗi đợt nhập.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading)
    return (
      <p className="text-sm text-muted">Đã lưu. Đang đối chiếu với Kế hoạch mua…</p>
    );
  if (items.length === 0) return null;

  const chosen = items.filter((s) => picked.has(s.expenseId));

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold">Những món này có trong Kế hoạch mua</h3>
        <p className="mt-1 text-xs text-muted">
          Đánh dấu đã mua để không bị tính hai lần: một lần ở Đã chi, một lần ở dự báo kế hoạch.
        </p>
      </div>

      <ul className="space-y-2">
        {items.map((s) => (
          <li key={s.expenseId} className="rounded-xl border border-border p-3">
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={picked.has(s.expenseId)}
                onChange={(e) =>
                  setPicked((prev) => {
                    const next = new Set(prev);
                    if (e.target.checked) next.add(s.expenseId);
                    else next.delete(s.expenseId);
                    return next;
                  })
                }
              />
              <span className="min-w-0">
                <span className="block truncate font-medium">{s.expenseDescription}</span>
                <span className="mt-0.5 block text-xs text-muted">
                  khớp với “{s.planLineName}” — {s.planLinePhase} ·{" "}
                  <span className="num">{formatVnd(s.planLineMid)}</span> đang nằm trong dự báo
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={pending || chosen.length === 0}
          onClick={() =>
            void run(async () => {
              for (const s of chosen) {
                const res = await linkExpenseToPlanLine({
                  expenseId: s.expenseId,
                  planLineId: s.planLineId,
                });
                if (!res.ok) return res;
              }
              return { ok: true as const };
            }, onDone)
          }
        >
          {pending ? "Đang gắn…" : `Đánh dấu đã mua (${chosen.length})`}
        </Button>
        <Button variant="secondary" onClick={onDone} disabled={pending}>
          Bỏ qua
        </Button>
      </div>
    </div>
  );
}
