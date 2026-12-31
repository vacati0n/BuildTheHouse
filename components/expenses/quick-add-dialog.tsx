"use client";

import { useMemo, useState, useRef } from "react";
import { useAction } from "@/components/use-action";
import { makeGuesser, parseQuickAdd, type ParsedLine } from "@/lib/parse/quick-add";
import { timKhoanMo } from "@/lib/parse/khop-khoan-mo";
import { parseMoneyInput } from "@/lib/parse/money";
import { formatVnd } from "@/lib/format";
import { createExpensesBatch } from "@/lib/actions/expenses";
import { PlanMatchPanel } from "@/components/plan/plan-match-panel";
import type { RefData } from "@/lib/dto";
import { Button } from "@/components/ui/button";
import { useModalKeys } from "@/components/ui/use-modal-keys";
import { Badge } from "@/components/ui/badge";
import { Textarea, Input, Label, Select } from "@/components/ui/field";
import { ItemPicker } from "./item-picker";

const SAMPLE = `đèn tròn tường 252500
2 foam đen : 294000
cọc đá bếp 10 triệu
lavabo master 2tr5
nêm + ke ốp gạch chưa có giá`;

type Row = ParsedLine & {
  amountText: string;
  vendorId: string | null;
  keep: boolean;
  /**
   * Khoản đang treo trong sổ mà dòng này chốt giá, nếu có.
   *
   * `null` = thêm dòng mới. Mặc định là khoản khớp được, vì chủ nhà gõ
   * "đợt 8 đã thanh toán" là đang nói về đợt 8 đã có trong sổ — thêm dòng thứ
   * hai mới là cái bất ngờ. Bảng xem trước hiện rõ và đổi lại được.
   */
  dienGiaCho: string | null;
};

export function QuickAddDialog({
  refData,
  onClose,
  onPickReceipt,
}: {
  refData: RefData | null;
  onClose: () => void;
  /** Có thì hiện lối rẽ sang đọc ảnh biên lai. Vắng thì màn hình như cũ. */
  onPickReceipt?: () => void;
}) {
  const { pending, error, setError, run } = useAction();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [savedIds, setSavedIds] = useState<string[] | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Mục 7 — Esc đóng được, Tab không lọt ra trang sau lưng.
  useModalKeys(true, panelRef, onClose);

  const guess = useMemo(
    () => (refData ? makeGuesser(refData.rules, refData.items) : undefined),
    [refData],
  );

  function preview() {
    const result = parseQuickAdd(text, guess ? { guessItem: guess } : {});
    const khoanMo = refData?.khoanMo ?? [];
    setRows(
      result.lines.map((l) => ({
        ...l,
        amountText: l.amount === null ? "" : String(l.amount),
        vendorId: null,
        keep: true,
        dienGiaCho: timKhoanMo(l, khoanMo)?.khoan.id ?? null,
      })),
    );
  }

  const kept = rows?.filter((r) => r.keep) ?? [];
  const total = kept.reduce((acc, r) => acc + (r.amount ?? 0n), 0n);
  const noPriceCount = kept.filter((r) => r.amount === null).length;
  const settleCount = kept.filter((r) => r.dienGiaCho).length;
  const missingItem = kept.filter((r) => !r.itemId).length;

  function patch(index: number, next: Partial<Row>) {
    setRows((prev) =>
      prev ? prev.map((r, i) => (i === index ? { ...r, ...next } : r)) : prev,
    );
  }

  function save() {
    const rowsToSave = kept.map((r) => ({
      itemId: r.itemId ?? "",
      description: r.description,
      amount: r.amount === null ? null : Number(r.amount),
      status: r.status,
      isDeposit: r.isDeposit,
      isEstimate: r.isEstimate,
      vendorId: r.vendorId,
      date: new Date().toISOString().slice(0, 10),
      dienGiaCho: r.dienGiaCho,
    }));
    void run(
      () => createExpensesBatch(rowsToSave),
      // Mục 5.6 — trước khi đóng, hỏi xem khoản vừa nhập có phải món đã nằm
      // trong Kế hoạch mua không, để không bị tính hai lần.
      (d) => (d && d.ids.length > 0 ? setSavedIds(d.ids) : onClose()),
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex" role="presentation">
      <div className="absolute inset-0 bg-black/25" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Nhập nhanh khoản chi"
        className="relative m-auto flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden border-border bg-surface max-sm:mt-auto max-sm:max-h-[94dvh] max-sm:rounded-t-2xl max-sm:border-t sm:rounded-2xl sm:border"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">Nhập nhanh</h2>
            <p className="text-xs text-muted">
              Dán nhiều dòng, mỗi dòng một khoản. Xem trước rồi mới lưu.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg px-2 py-1 text-muted hover:bg-surface-2 hover:text-ink"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {savedIds ? (
            <PlanMatchPanel expenseIds={savedIds} onDone={onClose} />
          ) : rows === null ? (
            <>
              <Label htmlFor="qa-text">Dán danh sách</Label>
              <Textarea
                id="qa-text"
                autoFocus
                rows={9}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={SAMPLE}
                className="font-mono text-[13px]"
              />
              <p className="mt-2 text-xs text-muted">
                Hiểu được: <span className="num">252500</span> ·{" "}
                <span className="num">1.231.056</span> · <span className="num">10 triệu</span> ·{" "}
                <span className="num">2tr5</span> · <span className="num">450k</span>. Viết “cọc”,
                “chưa trả”, “chưa có giá” để đánh dấu trạng thái.
              </p>
              {!refData ? (
                <p className="mt-2 text-xs text-muted">Đang tải danh sách hạng mục…</p>
              ) : null}
              {onPickReceipt ? (
                <div className="mt-4 border-t border-border pt-4">
                  <Button variant="secondary" onClick={onPickReceipt}>
                    Tải ảnh biên lai chuyển khoản
                  </Button>
                  <p className="mt-2 text-xs text-muted">
                    App đọc số tiền và nội dung chuyển khoản trên ảnh, bạn duyệt rồi mới vào sổ.
                    Ảnh được gửi tới Claude để đọc và không được lưu lại.
                  </p>
                </div>
              ) : null}
            </>
          ) : (
            <QuickAddPreview
              rows={rows}
              refData={refData}
              onPatch={patch}
              onBack={() => setRows(null)}
            />
          )}
        </div>

        <div className="border-t border-border px-5 py-4">
          {error ? (
            <p role="alert" className="mb-2 text-xs text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">Tổng đợt này</p>
              <p className="num text-lg font-semibold">{formatVnd(total)}</p>
              {rows ? (
                <p className="mt-0.5 text-xs text-muted">
                  {kept.length} khoản
                  {settleCount > 0 ? ` · ${settleCount} điền giá cho khoản cũ` : ""}
                  {noPriceCount > 0 ? ` · ${noPriceCount} chưa có giá` : ""}
                  {missingItem > 0 ? ` · ${missingItem} chưa chọn hạng mục` : ""}
                </p>
              ) : null}
            </div>
            {savedIds ? null : rows === null ? (
              <Button variant="primary" onClick={preview} disabled={!text.trim()}>
                Xem trước
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={save}
                disabled={pending || kept.length === 0 || missingItem > 0}
              >
                {pending
                  ? "Đang lưu…"
                  : settleCount > 0
                    ? `Lưu ${kept.length - settleCount} khoản mới + ${settleCount} điền giá`
                    : `Lưu ${kept.length} khoản`}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Tên khoản đang treo, để người dùng biết mình sắp điền giá vào đâu. */
function tenKhoanMo(refData: RefData | null, id: string): string {
  return refData?.khoanMo.find((k) => k.id === id)?.description ?? "(không còn trong sổ)";
}

function QuickAddPreview({
  rows,
  refData,
  onPatch,
  onBack,
}: {
  rows: Row[];
  refData: RefData | null;
  onPatch: (index: number, next: Partial<Row>) => void;
  onBack: () => void;
}) {
  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-medium">Xem trước {rows.length} dòng</h3>
        <Button size="sm" variant="ghost" onClick={onBack}>
          ← Sửa văn bản
        </Button>
      </div>

      <ul className="space-y-3">
        {rows.map((row, i) => {
          const asks = row.flags.filter((f) => f.ask);
          return (
            <li
              key={i}
              className={`rounded-xl border p-3 ${
                row.keep ? "border-border bg-surface" : "border-border bg-surface-2 opacity-60"
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={row.keep}
                  onChange={(e) => onPatch(i, { keep: e.target.checked })}
                  aria-label={`Lưu dòng ${i + 1}: ${row.description}`}
                  className="mt-1 h-4 w-4 accent-[var(--accent)]"
                />
                <div className="min-w-0 flex-1">
                  <Input
                    value={row.description}
                    onChange={(e) => onPatch(i, { description: e.target.value })}
                    aria-label={`Diễn giải dòng ${i + 1}`}
                    className="h-9"
                  />

                  <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_150px_120px]">
                    <ItemPicker
                      items={refData?.items ?? []}
                      value={row.itemId}
                      invalid={!row.itemId}
                      onChange={(itemId) => onPatch(i, { itemId })}
                    />
                    <Input
                      value={row.amountText}
                      inputMode="numeric"
                      placeholder="Chưa có giá"
                      aria-label={`Số tiền dòng ${i + 1}`}
                      onChange={(e) => {
                        const amount = parseMoneyInput(e.target.value);
                        onPatch(i, {
                          amountText: e.target.value,
                          amount,
                          status: amount === null ? "UNPAID" : row.status,
                        });
                      }}
                      className="num h-10"
                    />
                    <Select
                      value={row.status}
                      aria-label={`Trạng thái dòng ${i + 1}`}
                      onChange={(e) =>
                        onPatch(i, { status: e.target.value as "PAID" | "UNPAID" })
                      }
                      disabled={row.amount === null}
                      className="h-10"
                    >
                      <option value="PAID">Đã trả</option>
                      <option value="UNPAID">Chưa trả</option>
                    </Select>
                  </div>

                  {row.dienGiaCho ? (
                    <div className="mt-2 rounded-lg border border-accent-soft bg-accent-soft p-2">
                      <Label htmlFor={`dg-${i}`} className="text-xs">
                        Dòng này điền giá cho khoản đang treo
                      </Label>
                      <Select
                        id={`dg-${i}`}
                        value={row.dienGiaCho}
                        onChange={(e) => onPatch(i, { dienGiaCho: e.target.value || null })}
                        className="mt-1 h-9"
                      >
                        <option value={row.dienGiaCho}>
                          Điền giá cho: {tenKhoanMo(refData, row.dienGiaCho)}
                        </option>
                        <option value="">Không — thêm dòng mới</option>
                      </Select>
                    </div>
                  ) : null}

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {row.amount !== null ? (
                      <span className="num text-xs text-muted">{formatVnd(row.amount)}</span>
                    ) : null}
                    {row.qty !== null ? <Badge>SL {row.qty}</Badge> : null}
                    {row.isDeposit ? <Badge tone="accent">Cọc</Badge> : null}
                    {row.isEstimate ? <Badge tone="warning">Tạm tính</Badge> : null}
                    {row.amount === null ? <Badge tone="warning">Chưa có giá</Badge> : null}
                    {asks.map((f) => (
                      <Badge key={f.code} tone="warning">
                        {f.message}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
