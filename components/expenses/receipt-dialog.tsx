"use client";

import { useEffect, useRef, useState } from "react";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/field";
import { useModalKeys } from "@/components/ui/use-modal-keys";
import { PlanMatchPanel } from "@/components/plan/plan-match-panel";
import { createExpensesBatch } from "@/lib/actions/expenses";
import { readReceiptAction, receiptReadingAvailable } from "@/lib/actions/receipt";
import { checkUpload, MAX_BYTES } from "@/lib/receipt/validate";
import { ALLOWED_MIME, type ReceiptDraft } from "@/lib/receipt/types";
import { parseMoneyInput } from "@/lib/parse/money";
import { formatVnd } from "@/lib/format";
import type { RefData } from "@/lib/dto";
import { ItemPicker } from "./item-picker";

/**
 * Chụp biên lai chuyển khoản → đọc → xác nhận → vào sổ.
 *
 * Hộp thoại này chỉ là lớp vỏ: mọi việc đọc nằm trong `lib/receipt/`, nên đợt
 * sau trang trợ lý muốn đọc ảnh thì gọi thẳng vào đó, không phải lôi hộp thoại
 * này theo.
 *
 * Có một bước bấm nút giữa chừng cố ý không bỏ đi: chọn ảnh xong KHÔNG gửi
 * ngay. Màn hình nói rõ ảnh sắp rời khỏi máy rồi mới chờ chủ nhà bấm — biên
 * lai mang số tài khoản và tên thật, nên việc gửi nó đi phải là một lựa chọn
 * nhìn thấy được, không phải hệ quả của việc chạm nhầm nút.
 */

type Phase = "chon" | "xacnhan-gui" | "dang-doc" | "soat";

export function ReceiptDialog({
  refData,
  onClose,
}: {
  refData: RefData | null;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useModalKeys(true, panelRef, onClose);

  const [available, setAvailable] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<Phase>("chon");
  const [file, setFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<ReceiptDraft | null>(null);
  const [amountText, setAmountText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<string[] | null>(null);
  const { pending, error: saveError, run } = useAction();

  useEffect(() => {
    let alive = true;
    void receiptReadingAvailable().then((v) => {
      if (alive) setAvailable(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  function pick(next: File | null) {
    setError(null);
    if (!next) return;
    const check = checkUpload({ type: next.type, size: next.size });
    if (!check.ok) {
      setError(check.error);
      setFile(null);
      return;
    }
    setFile(next);
    setPhase("xacnhan-gui");
  }

  async function send() {
    if (!file) return;
    setPhase("dang-doc");
    setError(null);
    const form = new FormData();
    form.set("anh", file);
    const res = await readReceiptAction(form);
    // Ảnh đã làm xong việc của nó. Bỏ tham chiếu ngay để trình duyệt thu hồi
    // bộ nhớ, và để không có đường nào gửi lại nó lần nữa mà chủ nhà không biết.
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
    if (!res.ok || !res.data) {
      setError(res.ok ? "Đọc ảnh không ra gì cả." : res.error);
      setPhase("chon");
      return;
    }
    setDraft(res.data);
    setAmountText(res.data.amount ?? "");
    setPhase("soat");
  }

  function patch(next: Partial<ReceiptDraft>) {
    setDraft((prev) => (prev ? { ...prev, ...next } : prev));
  }

  function save() {
    if (!draft || !draft.itemId) return;
    void run(
      () =>
        createExpensesBatch([
          {
            itemId: draft.itemId!,
            description: draft.description,
            // Chuỗi chữ số đi thẳng xuống action, không qua Number: tiền trong
            // sổ là bigint và không có lý do gì để nó ghé qua float.
            amount: draft.amount,
            status: draft.amount === null ? "UNPAID" : "PAID",
            isDeposit: draft.isDeposit,
            isEstimate: draft.isEstimate,
            date: draft.date ?? new Date().toISOString().slice(0, 10),
            note: draft.transferNote,
          },
        ]),
      (d) => (d && d.ids.length > 0 ? setSavedIds(d.ids) : onClose()),
    );
  }

  const canSave = draft !== null && draft.itemId !== null && !pending;

  return (
    <div className="fixed inset-0 z-50 flex" role="presentation">
      <div className="absolute inset-0 bg-black/25" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Đọc ảnh biên lai chuyển khoản"
        className="relative m-auto flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden border-border bg-surface max-sm:mt-auto max-sm:max-h-[94dvh] max-sm:rounded-t-2xl max-sm:border-t sm:rounded-2xl sm:border"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">Ảnh biên lai chuyển khoản</h2>
            <p className="text-xs text-muted">
              Đọc số tiền và nội dung chuyển khoản, rồi bạn duyệt trước khi vào sổ.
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
          ) : available === false ? (
            <p className="text-sm text-muted">
              Chưa bật đọc ảnh biên lai: thiếu <code className="text-xs">ANTHROPIC_API_KEY</code>{" "}
              trong <code className="text-xs">.env</code>. Phần còn lại của sổ vẫn chạy bình
              thường, cứ nhập tay bằng nút “Nhập nhanh” nhé.
            </p>
          ) : phase === "soat" && draft ? (
            <ReceiptReview
              draft={draft}
              amountText={amountText}
              refData={refData}
              onAmountText={setAmountText}
              onPatch={patch}
            />
          ) : phase === "dang-doc" ? (
            <p className="py-6 text-center text-sm text-muted">Đang đọc ảnh…</p>
          ) : (
            <>
              <PrivacyNote />

              <input
                ref={fileRef}
                type="file"
                accept={ALLOWED_MIME.join(",")}
                className="sr-only"
                id="receipt-file"
                aria-label="Chọn ảnh biên lai chuyển khoản"
                onChange={(e) => pick(e.target.files?.[0] ?? null)}
              />

              {phase === "xacnhan-gui" && file ? (
                <div className="mt-4 rounded-xl border border-border bg-surface-2 p-3">
                  <p className="truncate text-sm font-medium">{file.name}</p>
                  <p className="num mt-0.5 text-xs text-muted">
                    {(file.size / 1024).toFixed(0)} KB
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="primary" onClick={() => void send()}>
                      Gửi ảnh đi đọc
                    </Button>
                    <Button variant="ghost" onClick={() => fileRef.current?.click()}>
                      Chọn ảnh khác
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-4">
                  <Button
                    variant="primary"
                    disabled={available === null}
                    onClick={() => fileRef.current?.click()}
                  >
                    Chọn ảnh biên lai
                  </Button>
                  <p className="mt-2 text-xs text-muted">
                    JPG, PNG, WEBP hoặc GIF, tối đa{" "}
                    <span className="num">{MAX_BYTES / 1024 / 1024}</span> MB.
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        <div className="border-t border-border px-5 py-4">
          {error || saveError ? (
            <p role="alert" className="mb-2 text-xs text-danger">
              {error ?? saveError}
            </p>
          ) : null}
          {savedIds || phase !== "soat" || !draft ? null : (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted">Số tiền ghi vào sổ</p>
                <p className="num text-lg font-semibold">
                  {draft.amount === null ? "Chưa có giá" : formatVnd(BigInt(draft.amount))}
                </p>
              </div>
              <Button variant="primary" onClick={save} disabled={!canSave}>
                {pending ? "Đang lưu…" : "Lưu vào sổ"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Nói thẳng ảnh sẽ đi đâu, trước khi nó đi. Không nhét vào tooltip, không viết
 * nhỏ hơn phần còn lại: đây là điều chủ nhà cần biết để quyết định.
 */
function PrivacyNote() {
  return (
    <div className="rounded-xl border border-border bg-surface-2 p-3 text-sm">
      <p>
        Ảnh biên lai sẽ được <strong>gửi tới Claude (Anthropic)</strong> để đọc số tiền và nội
        dung chuyển khoản. Ảnh chuyển khoản thường có số tài khoản, tên thật và số dư.
      </p>
      <p className="mt-2 text-muted">
        App <strong>không lưu ảnh</strong>: đọc xong là bỏ, không ghi xuống đĩa, không vào
        database. Chỉ gửi đúng tấm ảnh bạn chọn, không gửi kèm gì khác.
      </p>
    </div>
  );
}

function ReceiptReview({
  draft,
  amountText,
  refData,
  onAmountText,
  onPatch,
}: {
  draft: ReceiptDraft;
  amountText: string;
  refData: RefData | null;
  onAmountText: (v: string) => void;
  onPatch: (next: Partial<ReceiptDraft>) => void;
}) {
  return (
    <>
      {draft.transferNote ? (
        <div className="mb-3 rounded-xl border border-border bg-surface-2 p-3">
          <p className="text-xs text-muted">Nội dung chuyển khoản đọc được</p>
          <p className="mt-0.5 font-mono text-[13px]">{draft.transferNote}</p>
        </div>
      ) : null}

      {draft.warnings.length > 0 ? (
        <ul className="mb-3 space-y-1">
          {draft.warnings.map((w) => (
            <li key={w} className="text-xs text-warning">
              • {w}
            </li>
          ))}
        </ul>
      ) : null}

      <Label htmlFor="rc-desc">Diễn giải</Label>
      <Input
        id="rc-desc"
        value={draft.description}
        onChange={(e) => onPatch({ description: e.target.value })}
      />

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="rc-amount">Số tiền</Label>
          <Input
            id="rc-amount"
            value={amountText}
            inputMode="numeric"
            placeholder="Chưa đọc được — nhập tay"
            className="num"
            onChange={(e) => {
              onAmountText(e.target.value);
              const parsed = parseMoneyInput(e.target.value);
              onPatch({ amount: parsed === null ? null : parsed.toString() });
            }}
          />
        </div>
        <div>
          <Label htmlFor="rc-date">Ngày</Label>
          <Input
            id="rc-date"
            type="date"
            value={draft.date ?? ""}
            onChange={(e) => onPatch({ date: e.target.value || null })}
          />
        </div>
      </div>

      <div className="mt-3">
        <Label htmlFor="rc-item">
          Hạng mục{draft.needsItemChoice ? " — chọn giúp mình" : ""}
        </Label>
        <ItemPicker
          id="rc-item"
          items={refData?.items ?? []}
          value={draft.itemId}
          invalid={draft.itemId === null}
          onChange={(itemId) => {
            const found = refData?.items.find((i) => i.id === itemId) ?? null;
            onPatch({
              itemId,
              itemLabel: found === null ? null : `${found.code} ${found.name}`,
            });
          }}
        />
        {refData === null ? (
          <p className="mt-1 text-xs text-muted">Đang tải danh sách hạng mục…</p>
        ) : null}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="rc-deposit">Loại khoản</Label>
          <Select
            id="rc-deposit"
            value={draft.isDeposit ? "coc" : "thuong"}
            onChange={(e) => onPatch({ isDeposit: e.target.value === "coc" })}
          >
            <option value="thuong">Khoản chi thường</option>
            <option value="coc">Tiền cọc</option>
          </Select>
        </div>
        <div className="flex items-end">
          <div className="flex flex-wrap gap-1.5 pb-2">
            <Badge tone="accent">Đã chuyển khoản</Badge>
            {draft.isEstimate ? <Badge tone="warning">Tạm tính</Badge> : null}
            {draft.amount === null ? <Badge tone="warning">Chưa có giá</Badge> : null}
          </div>
        </div>
      </div>
    </>
  );
}
