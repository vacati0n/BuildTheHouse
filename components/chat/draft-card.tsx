"use client";

import { useState } from "react";
import { formatVnd } from "@/lib/format";
import { parseMoneyInput } from "@/lib/parse/money";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/field";
import { ItemPicker } from "@/components/expenses/item-picker";
import type { ItemRef } from "@/lib/dto";
import type { ChatDraft } from "@/lib/chat/types";

/**
 * Thẻ xác nhận một khoản chi bot đề nghị.
 *
 * Bot chỉ đề nghị; con số chỉ vào sổ khi người dùng bấm Lưu ở dưới. Mọi ô đều
 * sửa được ngay tại đây, vì chỗ dễ sai nhất là số tiền và hạng mục.
 */
export function DraftCard({
  draft,
  items,
  onChange,
  onRemove,
  disabled,
}: {
  draft: ChatDraft;
  items: ItemRef[];
  onChange: (next: ChatDraft) => void;
  onRemove: () => void;
  disabled?: boolean;
}) {
  const [amountText, setAmountText] = useState(
    draft.amount === null ? "" : draft.amount,
  );

  const amount = draft.amount === null ? null : BigInt(draft.amount);

  function commitAmount(raw: string): void {
    setAmountText(raw);
    if (raw.trim() === "") {
      onChange({ ...draft, amount: null, status: "UNPAID" });
      return;
    }
    const money = parseMoneyInput(raw);
    onChange({ ...draft, amount: money === null ? null : money.toString() });
  }

  return (
    <div className="rounded-xl border border-border bg-bg p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <Input
          aria-label="Diễn giải"
          value={draft.description}
          disabled={disabled}
          onChange={(e) => onChange({ ...draft, description: e.target.value })}
          className="flex-1 font-medium"
        />
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          aria-label={`Bỏ khoản "${draft.description}"`}
          className="rounded-lg px-2 py-1 text-muted transition-colors hover:bg-surface-2 hover:text-danger"
        >
          ✕
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={`amt-${draft.key}`}>Số tiền</Label>
          <Input
            id={`amt-${draft.key}`}
            inputMode="numeric"
            value={amountText}
            disabled={disabled}
            placeholder="Để trống nếu chưa có giá"
            onChange={(e) => commitAmount(e.target.value)}
          />
          <p className="num mt-1 text-xs text-muted">
            {amount === null ? "Chưa có giá — không cộng vào tổng nào" : formatVnd(amount)}
          </p>
        </div>

        <div>
          <Label htmlFor={`item-${draft.key}`}>Hạng mục</Label>
          <ItemPicker
            id={`item-${draft.key}`}
            items={items}
            value={draft.itemId}
            invalid={draft.itemId === null}
            onChange={(itemId) => {
              const it = items.find((x) => x.id === itemId) ?? null;
              onChange({
                ...draft,
                itemId,
                itemLabel: it === null ? null : `${it.code} ${it.name}`,
              });
            }}
          />
        </div>

        <div>
          <Label htmlFor={`st-${draft.key}`}>Trạng thái</Label>
          <Select
            id={`st-${draft.key}`}
            value={draft.status}
            disabled={disabled || amount === null}
            onChange={(e) =>
              onChange({ ...draft, status: e.target.value === "PAID" ? "PAID" : "UNPAID" })
            }
          >
            <option value="PAID">Đã trả</option>
            <option value="UNPAID">Chưa trả (công nợ)</option>
          </Select>
        </div>

        <div>
          <Label htmlFor={`d-${draft.key}`}>Ngày</Label>
          <Input
            id={`d-${draft.key}`}
            type="date"
            value={draft.date ?? ""}
            disabled={disabled}
            onChange={(e) => onChange({ ...draft, date: e.target.value || null })}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {draft.isDeposit ? <Badge tone="accent">Cọc</Badge> : null}
        {draft.isEstimate ? <Badge tone="warning">Tạm tính</Badge> : null}
        {draft.vendorLabel !== null ? (
          <Badge tone="neutral">{draft.vendorLabel}</Badge>
        ) : null}
        {draft.source === "claude" ? (
          <Badge tone="neutral">Claude đọc câu này — kiểm lại số giúp mình</Badge>
        ) : null}
      </div>

      {draft.warnings.length > 0 ? (
        <ul className="mt-2 space-y-0.5">
          {draft.warnings.map((w, i) => (
            <li key={i} className="text-xs text-warning">
              {w}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
