"use client";

import { useState } from "react";
import { useAction } from "@/components/use-action";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { ItemPicker } from "@/components/expenses/item-picker";
import { parseMoneyInput } from "@/lib/parse/money";
import { formatVnd } from "@/lib/format";
import { deletePlanLine, upsertPlanLine } from "@/lib/actions/plan";
import type { ItemRef } from "@/lib/dto";
import type { PlanLineData } from "./plan-board";

export function PlanLineDialog({
  line,
  items,
  onClose,
}: {
  line: PlanLineData | null;
  items: ItemRef[];
  onClose: () => void;
}) {
  const { pending, error, run } = useAction();
  const [name, setName] = useState(line?.name ?? "");
  const [phase, setPhase] = useState(line?.phase ?? "NOW");
  const [itemId, setItemId] = useState<string | null>(line?.itemId ?? null);
  const [qty, setQty] = useState(String(line?.qty ?? 1));
  const [unit, setUnit] = useState(line?.unit ?? "gói");
  const [midText, setMidText] = useState(line ? String(line.priceMid) : "");
  const [savingText, setSavingText] = useState(line ? String(line.priceSaving) : "");
  const [deferrable, setDeferrable] = useState(line?.deferrable ?? false);
  const [note, setNote] = useState(line?.note ?? "");

  const qtyNum = Math.max(1, Number(qty) || 1);
  const mid = Number(parseMoneyInput(midText) ?? 0n);
  const saving = Number(parseMoneyInput(savingText) ?? 0n);
  const tooCheap = saving > mid && mid > 0;
  const valid = name.trim().length > 0 && mid > 0 && saving > 0 && !tooCheap;

  return (
    <Drawer
      open
      onClose={onClose}
      title={line ? "Sửa món trong kế hoạch" : "Thêm món vào kế hoạch"}
      subtitle="Giá tầm trung và giá tiết kiệm để so hai phương án."
    >
      <div className="space-y-4">
        <div>
          <Label htmlFor="pl-name">Tên món</Label>
          <Input
            id="pl-name"
            autoFocus
            value={name}
            placeholder="vd. Đèn trần phòng khách"
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="pl-phase">Đợt mua</Label>
            <Select id="pl-phase" value={phase} onChange={(e) => setPhase(e.target.value)}>
              <option value="NOW">Ngay bây giờ</option>
              <option value="INSTALL">Lắp thiết bị</option>
              <option value="MOVE_IN">Trước khi dọn vào</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="pl-item">Hạng mục (để gắn chi phí sau này)</Label>
            <ItemPicker id="pl-item" items={items} value={itemId} onChange={setItemId} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="pl-qty">Số lượng</Label>
            <Input
              id="pl-qty"
              className="num"
              inputMode="numeric"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="pl-unit">Đơn vị tính</Label>
            <Input id="pl-unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="pl-mid">Đơn giá tầm trung</Label>
            <Input
              id="pl-mid"
              className="num"
              inputMode="numeric"
              placeholder="vd. 1tr2"
              value={midText}
              onChange={(e) => setMidText(e.target.value)}
            />
            {mid > 0 ? (
              <p className="num mt-1 text-xs text-muted">
                {qtyNum} × {formatVnd(mid)} = {formatVnd(qtyNum * mid)}
              </p>
            ) : null}
          </div>
          <div>
            <Label htmlFor="pl-saving">Đơn giá tiết kiệm</Label>
            <Input
              id="pl-saving"
              className="num"
              inputMode="numeric"
              placeholder="vd. 800k"
              value={savingText}
              onChange={(e) => setSavingText(e.target.value)}
            />
            {saving > 0 ? (
              <p className="num mt-1 text-xs text-muted">
                {qtyNum} × {formatVnd(saving)} = {formatVnd(qtyNum * saving)}
              </p>
            ) : null}
          </div>
        </div>

        {tooCheap ? (
          <p role="alert" className="text-xs text-danger">
            Giá tiết kiệm đang cao hơn giá tầm trung — kiểm tra lại hai ô giá.
          </p>
        ) : null}

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={deferrable}
            onChange={(e) => setDeferrable(e.target.checked)}
          />
          Có thể hoãn nếu thiếu tiền
        </label>

        <div>
          <Label htmlFor="pl-note">Ghi chú</Label>
          <Textarea
            id="pl-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            disabled={pending || !valid}
            onClick={() =>
              void run(
                () =>
                  upsertPlanLine({
                    id: line?.id,
                    phase: phase as "NOW",
                    itemId,
                    name,
                    qty: qtyNum,
                    unit,
                    priceMid: mid,
                    priceSaving: saving,
                    deferrable,
                    status: (line?.status ?? "TODO") as "TODO",
                    note: note.trim() || null,
                  }),
                () => onClose(),
              )
            }
          >
            {pending ? "Đang lưu…" : "Lưu"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          {line ? (
            <Button
              variant="danger"
              className="ml-auto"
              disabled={pending || line.linkedExpenseCount > 0}
              title={
                line.linkedExpenseCount > 0
                  ? "Đang gắn khoản chi — gỡ liên kết trước khi xoá"
                  : undefined
              }
              onClick={() => void run(() => deletePlanLine(line.id), () => onClose())}
            >
              Xoá
            </Button>
          ) : null}
        </div>
      </div>
    </Drawer>
  );
}
