"use client";

import { useState } from "react";
import { useAction } from "@/components/use-action";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { ItemPicker } from "@/components/expenses/item-picker";
import { parseMoneyInput } from "@/lib/parse/money";
import { formatVnd, toDateInput } from "@/lib/format";
import { markPlanLinePurchased } from "@/lib/actions/plan";
import type { ItemRef, VendorRef } from "@/lib/dto";
import type { PlanLineData } from "./plan-board";

/**
 * "Đánh dấu đã mua" — mục 5.6 chống tính trùng.
 * Khoản chi tạo ra được GẮN với dòng kế hoạch; dòng đó chuyển sang "đã mua" nên
 * số tiền chỉ còn nằm ở "Đã chi", không còn nằm trong dự báo kế hoạch mua.
 */
export function PurchaseDialog({
  line,
  items,
  vendors,
  onClose,
}: {
  line: PlanLineData;
  items: ItemRef[];
  vendors: VendorRef[];
  onClose: () => void;
}) {
  const { pending, error, run } = useAction();
  const [itemId, setItemId] = useState<string | null>(line.itemId);
  const [description, setDescription] = useState(line.name);
  const [amountText, setAmountText] = useState(String(line.mid));
  const [vendorId, setVendorId] = useState("");
  const [date, setDate] = useState(toDateInput(new Date()));
  const [status, setStatus] = useState<"PAID" | "UNPAID">("PAID");
  const [note, setNote] = useState("");

  const amount = Number(parseMoneyInput(amountText) ?? 0n);
  const diff = amount - line.mid;
  const valid = Boolean(itemId) && amount > 0 && description.trim().length > 0;

  return (
    <Drawer
      open
      onClose={onClose}
      title={`Đã mua — ${line.name}`}
      subtitle="Ghi khoản chi thật và loại món này khỏi dự báo kế hoạch."
    >
      <div className="space-y-4">
        <dl className="space-y-2 rounded-xl border border-border p-3 text-sm">
          <Row label="Dự tính tầm trung" value={formatVnd(line.mid)} />
          <Row label="Dự tính tiết kiệm" value={formatVnd(line.saving)} />
          <Row label="Số lượng" value={`${line.qty} ${line.unit}`} />
        </dl>

        <div>
          <Label htmlFor="pb-item">Hạng mục</Label>
          <ItemPicker
            id="pb-item"
            items={items}
            value={itemId}
            onChange={setItemId}
            invalid={!itemId}
          />
          {!itemId ? (
            <p className="mt-1 text-xs text-warning">
              Chọn hạng mục thì khoản chi mới vào đúng nhóm.
            </p>
          ) : null}
        </div>

        <div>
          <Label htmlFor="pb-desc">Diễn giải</Label>
          <Input
            id="pb-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="pb-amount">Số tiền thật đã trả</Label>
            <Input
              id="pb-amount"
              className="num"
              inputMode="numeric"
              autoFocus
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
            />
            {amount > 0 ? (
              <p className="num mt-1 text-xs text-muted">
                {formatVnd(amount)}
                {diff !== 0 ? (
                  <>
                    {" — "}
                    <span className={diff > 0 ? "text-warning" : "text-accent"}>
                      {diff > 0 ? "đắt hơn" : "rẻ hơn"} dự tính {formatVnd(Math.abs(diff))}
                    </span>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
          <div>
            <Label htmlFor="pb-date">Ngày</Label>
            <Input
              id="pb-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="pb-vendor">Nhà cung cấp</Label>
            <Select id="pb-vendor" value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
              <option value="">— Không ghi —</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="pb-status">Tình trạng</Label>
            <Select
              id="pb-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as "PAID")}
            >
              <option value="PAID">Đã trả</option>
              <option value="UNPAID">Chưa trả (ghi nợ)</option>
            </Select>
          </div>
        </div>

        <div>
          <Label htmlFor="pb-note">Ghi chú</Label>
          <Textarea id="pb-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        <p className="rounded-xl bg-accent-soft px-3 py-2 text-xs text-accent">
          Sau khi lưu, “{line.name}” không còn được cộng vào Kế hoạch mua nữa — số tiền này chỉ
          nằm ở Đã chi, nên không bị tính hai lần.
        </p>

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex gap-2">
          <Button
            variant="primary"
            disabled={pending || !valid}
            onClick={() =>
              void run(
                () =>
                  markPlanLinePurchased({
                    planLineId: line.id,
                    itemId: itemId ?? "",
                    amount,
                    description,
                    vendorId: vendorId || null,
                    date,
                    status,
                    note: note.trim() || null,
                  }),
                () => onClose(),
              )
            }
          >
            {pending ? "Đang ghi…" : "Ghi khoản chi"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="num">{value}</dd>
    </div>
  );
}
