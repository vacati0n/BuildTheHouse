"use client";

import { useState } from "react";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { parseMoneyInput } from "@/lib/parse/money";
import { formatVnd } from "@/lib/format";
import { updateProject } from "@/lib/actions/settings";

export function ProjectSettings({
  data,
}: {
  data: { name: string; budget: number; contingencyPct: number; nearLimitPct: number };
}) {
  const { pending, error, run } = useAction();
  const [name, setName] = useState(data.name);
  const [budgetText, setBudgetText] = useState(String(data.budget));
  const [contingency, setContingency] = useState(String(data.contingencyPct));
  const [nearLimit, setNearLimit] = useState(String(data.nearLimitPct));
  const [saved, setSaved] = useState(false);

  const budget = Number(parseMoneyInput(budgetText) ?? 0n);
  const dirty =
    name !== data.name ||
    budget !== data.budget ||
    Number(contingency) !== data.contingencyPct ||
    Number(nearLimit) !== data.nearLimitPct;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="pj-name">Tên dự án</Label>
          <Input id="pj-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="pj-budget">Ngân sách</Label>
          <Input
            id="pj-budget"
            className="num"
            inputMode="numeric"
            value={budgetText}
            onChange={(e) => setBudgetText(e.target.value)}
          />
          {budget > 0 ? (
            <p className="num mt-1 text-xs text-muted">{formatVnd(budget)}</p>
          ) : null}
        </div>
        <div>
          <Label htmlFor="pj-cont">% dự phòng cho kế hoạch mua</Label>
          <Input
            id="pj-cont"
            className="num"
            inputMode="numeric"
            value={contingency}
            onChange={(e) => setContingency(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted">
            Cộng thêm vào tổng kế hoạch mua để phòng giá tăng.
          </p>
        </div>
        <div>
          <Label htmlFor="pj-near">Ngưỡng cảnh báo sắp hết dự toán (%)</Label>
          <Input
            id="pj-near"
            className="num"
            inputMode="numeric"
            value={nearLimit}
            onChange={(e) => setNearLimit(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted">
            Hạng mục chi quá mức này sẽ hiện cảnh báo trước khi vượt hẳn.
          </p>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
      {saved && !dirty ? <p className="text-xs text-accent">Đã lưu.</p> : null}

      <Button
        variant="primary"
        disabled={pending || !dirty || budget <= 0}
        onClick={() =>
          void run(
            () =>
              updateProject({
                name,
                budget,
                contingencyPct: Number(contingency),
                nearLimitPct: Number(nearLimit),
              }),
            () => setSaved(true),
          )
        }
      >
        {pending ? "Đang lưu…" : "Lưu thay đổi"}
      </Button>
    </div>
  );
}
