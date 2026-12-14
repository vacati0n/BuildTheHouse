"use client";

import { useEffect, useState } from "react";
import { useAction } from "@/components/use-action";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { ItemPicker } from "./item-picker";
import { parseMoneyInput } from "@/lib/parse/money";
import { formatDateTime, formatVnd } from "@/lib/format";
import { deleteExpense, updateExpense, createExpense } from "@/lib/actions/expenses";
import { unlinkExpenseFromPlanLine } from "@/lib/actions/plan";
import type { ExpenseRow } from "./types";
import type { RefData } from "@/lib/dto";

interface HistoryEntry {
  id: string;
  action: string;
  summary: string | null;
  at: string;
}

const ACTION_LABEL: Record<string, string> = {
  CREATE: "Tạo",
  UPDATE: "Sửa",
  DELETE: "Xoá",
  RESTORE: "Khôi phục",
};

export function ExpenseDialog({
  row,
  refData,
  onClose,
}: {
  row: ExpenseRow | null;
  refData: RefData;
  onClose: () => void;
}) {
  const { pending, error, setError, run } = useAction();
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);

  const [form, setForm] = useState({
    itemId: row?.itemId ?? null,
    vendorId: row?.vendorId ?? null,
    description: row?.description ?? "",
    amountText: row?.amount === null || row?.amount === undefined ? "" : String(row.amount),
    amount: row?.amount ?? null,
    date: row?.date ?? new Date().toISOString().slice(0, 10),
    status: row?.status ?? ("PAID" as "PAID" | "UNPAID"),
    isDeposit: row?.isDeposit ?? false,
    isEstimate: row?.isEstimate ?? false,
    kind: row?.kind ?? ("NORMAL" as "NORMAL" | "LOSS" | "RECOVERY"),
    note: row?.note ?? "",
  });

  useEffect(() => {
    if (!row) return;
    let cancelled = false;
    void fetch(`/api/audit?entity=Expense&id=${row.id}`)
      .then((r) => r.json() as Promise<{ entries: HistoryEntry[] }>)
      .then((d) => {
        if (!cancelled) setHistory(d.entries);
      })
      .catch(() => setHistory([]));
    return () => {
      cancelled = true;
    };
  }, [row]);

  function save() {
    setError(null);
    if (!form.itemId) {
      setError("Chọn hạng mục trước đã.");
      return;
    }
    const payload = {
      id: row?.id,
      itemId: form.itemId,
      vendorId: form.vendorId,
      description: form.description,
      amount: form.amount === null ? null : Number(form.amount),
      date: form.date || null,
      status: form.status,
      isDeposit: form.isDeposit,
      isEstimate: form.isEstimate,
      kind: form.kind,
      note: form.note || null,
    };
    void run(() => (row ? updateExpense(payload) : createExpense(payload)), () => onClose());
  }

  function remove() {
    if (!row) return;
    void run(() => deleteExpense(row.id), () => onClose());
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={row ? "Sửa khoản chi" : "Thêm khoản chi"}
      subtitle={row ? `Mục ${row.itemCode} · ${row.itemName}` : undefined}
    >
      <div className="space-y-4">
        <div>
          <Label htmlFor="ex-desc">Diễn giải</Label>
          <Input
            id="ex-desc"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <div>
          <Label htmlFor="ex-item">Hạng mục</Label>
          <ItemPicker
            id="ex-item"
            items={refData.items}
            value={form.itemId}
            onChange={(itemId) => setForm({ ...form, itemId })}
            invalid={!form.itemId}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="ex-amount">Số tiền</Label>
            <Input
              id="ex-amount"
              inputMode="numeric"
              className="num"
              placeholder="Để trống = chưa có giá"
              value={form.amountText}
              onChange={(e) => {
                const amount = parseMoneyInput(e.target.value);
                setForm({
                  ...form,
                  amountText: e.target.value,
                  amount: amount === null ? null : Number(amount),
                  status: amount === null ? "UNPAID" : form.status,
                });
              }}
            />
            <p className="mt-1 text-xs text-muted">
              {form.amount === null ? "Chưa có giá" : formatVnd(form.amount)}
            </p>
          </div>
          <div>
            <Label htmlFor="ex-date">Ngày</Label>
            <Input
              id="ex-date"
              type="date"
              value={form.date ?? ""}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="ex-status">Trạng thái</Label>
            <Select
              id="ex-status"
              value={form.status}
              disabled={form.amount === null}
              onChange={(e) => setForm({ ...form, status: e.target.value as "PAID" | "UNPAID" })}
            >
              <option value="PAID">Đã thanh toán</option>
              <option value="UNPAID">Chưa thanh toán</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="ex-vendor">Nhà cung cấp</Label>
            <Select
              id="ex-vendor"
              value={form.vendorId ?? ""}
              onChange={(e) => setForm({ ...form, vendorId: e.target.value || null })}
            >
              <option value="">— Không gán —</option>
              {refData.vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <fieldset className="flex flex-wrap gap-4">
          <legend className="sr-only">Đánh dấu</legend>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isDeposit}
              onChange={(e) => setForm({ ...form, isDeposit: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Tiền cọc
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isEstimate}
              onChange={(e) => setForm({ ...form, isEstimate: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Tạm tính
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.kind === "RECOVERY"}
              onChange={(e) =>
                setForm({ ...form, kind: e.target.checked ? "RECOVERY" : "NORMAL" })
              }
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Thu hồi (trừ vào đã chi)
          </label>
        </fieldset>

        <div>
          <Label htmlFor="ex-note">Ghi chú</Label>
          <Textarea
            id="ex-note"
            rows={2}
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
        </div>

        {row?.planLineId ? (
          <div className="rounded-xl border border-border p-3 text-xs">
            <p className="text-muted">
              Khoản này gắn với món “{row.planLineName ?? "trong kế hoạch mua"}” nên món đó
              không còn được cộng vào dự báo Kế hoạch mua.
            </p>
            <Button
              size="sm"
              variant="ghost"
              className="mt-2"
              disabled={pending}
              onClick={() =>
                void run(() => unlinkExpenseFromPlanLine(row.id), () => onClose())
              }
            >
              Gỡ liên kết — tính lại vào dự báo
            </Button>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex gap-2">
          <Button variant="primary" onClick={save} disabled={pending}>
            {pending ? "Đang lưu…" : "Lưu"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          {row ? (
            <Button variant="danger" onClick={remove} disabled={pending} className="ml-auto">
              Xoá
            </Button>
          ) : null}
        </div>

        {row ? (
          <div className="border-t border-border pt-4">
            <h3 className="mb-2 text-sm font-medium">Lịch sử thay đổi</h3>
            {history === null ? (
              <p className="text-xs text-muted">Đang tải…</p>
            ) : history.length === 0 ? (
              <p className="text-xs text-muted">Chưa có thay đổi nào được ghi lại.</p>
            ) : (
              <ul className="space-y-1.5">
                {history.map((h) => (
                  <li key={h.id} className="flex gap-2 text-xs">
                    <span className="num shrink-0 text-muted">{formatDateTime(h.at)}</span>
                    <span className="text-muted">{ACTION_LABEL[h.action] ?? h.action}</span>
                    <span className="min-w-0 flex-1">{h.summary}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
