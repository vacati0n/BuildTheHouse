"use client";

import { useEffect, useRef, useState } from "react";
import { applyProposal, chatTurn } from "@/lib/actions/chat";
import { createExpensesBatch } from "@/lib/actions/expenses";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { PlanMatchPanel } from "@/components/plan/plan-match-panel";
import { formatVnd } from "@/lib/format";
import type { ItemRef } from "@/lib/dto";
import type { ChatDraft, ChatProposal, ChatTurn } from "@/lib/chat/types";
import { DraftCard } from "./draft-card";
import { ProposalCard } from "./proposal-card";

const GREETING: ChatTurn = {
  role: "bot",
  text: "Chào bạn. Vừa chi gì thì kể mình nghe, mình ghi vào sổ cho. Hỏi “còn bao nhiêu tiền” cũng được.",
};

const EXAMPLES = [
  "đèn ốp trần phòng khách 2.500.000",
  "hôm qua trả thợ sơn 5 triệu, còn nợ 2 triệu nữa",
  "mình tiêu hết bao nhiêu rồi?",
];

/** Người xem không ghi được gì, nên chỉ gợi ý câu hỏi. */
const EXAMPLES_READONLY = [
  "mình tiêu hết bao nhiêu rồi?",
  "có vượt ngân sách không",
  "công nợ đang bao nhiêu",
];

export function ChatView({
  items,
  claude,
  readOnly = false,
}: {
  items: ItemRef[];
  claude: boolean;
  readOnly?: boolean;
}) {
  const [turns, setTurns] = useState<ChatTurn[]>([
    readOnly
      ? {
          role: "bot",
          text: "Chào bạn. Bạn đang xem qua link chỉ xem — mình tra số trong sổ giúp được, nhưng không ghi hay sửa gì cả.",
        }
      : GREETING,
  ]);
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<ChatDraft[]>([]);
  const [proposals, setProposals] = useState<ChatProposal[]>([]);
  const [thinking, setThinking] = useState(false);
  const [savedIds, setSavedIds] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { pending, error: saveError, run } = useAction();

  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, drafts, proposals, savedIds]);

  /**
   * Duyệt một đề nghị — đây mới là lúc sổ đổi. `useAction` làm mới dữ liệu
   * ngay sau đó nên dashboard thấy số mới, đúng mục 7.
   */
  function approve(p: ChatProposal): void {
    void run(
      () => applyProposal(p),
      (data) => {
        setProposals((list) => list.filter((x) => x.key !== p.key));
        setTurns((t) => [...t, { role: "bot", text: data?.message ?? "Xong rồi." }]);
      },
    );
  }

  async function send(message: string): Promise<void> {
    const clean = message.trim();
    if (clean === "" || thinking) return;

    const history = turns;
    setTurns([...history, { role: "user", text: clean }]);
    setText("");
    setDrafts([]);
    setProposals([]);
    setSavedIds(null);
    setError(null);
    setThinking(true);

    try {
      const res = await chatTurn(history, clean);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const answer = res.data!;
      setTurns((t) => [...t, { role: "bot", text: answer.reply }]);
      setDrafts(answer.drafts);
      setProposals(answer.proposals ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không gửi được, thử lại nhé.");
    } finally {
      setThinking(false);
    }
  }

  const ready = drafts.filter((d) => d.itemId !== null);
  const missingItem = drafts.length - ready.length;
  const total = drafts.reduce((a, d) => a + (d.amount === null ? 0n : BigInt(d.amount)), 0n);

  function save(): void {
    if (ready.length === 0) return;
    void run(
      () =>
        createExpensesBatch(
          ready.map((d) => ({
            itemId: d.itemId!,
            vendorId: d.vendorId,
            description: d.description,
            amount: d.amount,
            date: d.date,
            status: d.status,
            isDeposit: d.isDeposit,
            isEstimate: d.isEstimate,
            note: d.note,
          })),
        ),
      (data) => {
        setDrafts([]);
        setTurns((t) => [
          ...t,
          {
            role: "bot",
            text: `Ghi xong ${ready.length === 1 ? "khoản này" : `${ready.length} khoản`} vào sổ rồi. Dashboard đã đổi số.`,
          },
        ]);
        // Mục 5.6 — hỏi xem món vừa ghi có nằm trong Kế hoạch mua không, để
        // khỏi bị tính hai lần.
        if (data && data.ids.length > 0) setSavedIds(data.ids);
      },
    );
  }

  return (
    <div className="flex h-[calc(100dvh-13rem)] flex-col gap-3 md:h-[calc(100dvh-11rem)]">
      <div className="card flex-1 overflow-y-auto p-4" aria-live="polite">
        <ol className="space-y-3">
          {turns.map((t, i) => (
            <li
              key={i}
              className={t.role === "user" ? "flex justify-end" : "flex justify-start"}
            >
              <div
                className={
                  t.role === "user"
                    ? "max-w-[85%] rounded-2xl rounded-br-sm bg-accent px-3.5 py-2 text-sm text-accent-ink"
                    : "max-w-[85%] rounded-2xl rounded-bl-sm bg-surface-2 px-3.5 py-2 text-sm"
                }
              >
                <span className="sr-only">{t.role === "user" ? "Bạn: " : "Trợ lý: "}</span>
                {t.text}
              </div>
            </li>
          ))}

          {thinking ? (
            <li className="flex justify-start">
              <div className="rounded-2xl rounded-bl-sm bg-surface-2 px-3.5 py-2 text-sm text-muted">
                Đang đọc…
              </div>
            </li>
          ) : null}
        </ol>

        {drafts.length > 0 ? (
          <section className="mt-4" aria-label="Khoản chi chờ xác nhận">
            <h2 className="mb-2 text-xs font-medium text-muted">
              Xem lại rồi bấm Lưu — chưa có gì vào sổ cả
            </h2>
            <div className="space-y-2">
              {drafts.map((d) => (
                <DraftCard
                  key={d.key}
                  draft={d}
                  items={items}
                  disabled={pending}
                  onChange={(next) =>
                    setDrafts((list) => list.map((x) => (x.key === d.key ? next : x)))
                  }
                  onRemove={() =>
                    setDrafts((list) => list.filter((x) => x.key !== d.key))
                  }
                />
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="num text-sm text-muted">
                Tổng {formatVnd(total)}
                {missingItem > 0 ? (
                  <span className="text-warning"> · {missingItem} khoản chưa chọn hạng mục</span>
                ) : null}
              </p>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setDrafts([])} disabled={pending}>
                  Bỏ hết
                </Button>
                <Button
                  variant="primary"
                  onClick={save}
                  disabled={pending || ready.length === 0}
                >
                  {pending
                    ? "Đang lưu…"
                    : `Lưu ${ready.length === 1 ? "khoản này" : `${ready.length} khoản`}`}
                </Button>
              </div>
            </div>
          </section>
        ) : null}

        {proposals.length > 0 ? (
          <section className="mt-4" aria-label="Đề nghị sửa sổ chờ duyệt">
            <h2 className="mb-2 text-xs font-medium text-muted">
              Chờ bạn duyệt — chưa có gì đổi trong sổ
            </h2>
            <div className="space-y-2">
              {proposals.map((p) => (
                <ProposalCard
                  key={p.key}
                  proposal={p}
                  disabled={pending}
                  onApprove={() => approve(p)}
                  onDismiss={() =>
                    setProposals((list) => list.filter((x) => x.key !== p.key))
                  }
                />
              ))}
            </div>
          </section>
        ) : null}

        {savedIds !== null ? (
          <div className="mt-4">
            <PlanMatchPanel expenseIds={savedIds} onDone={() => setSavedIds(null)} />
          </div>
        ) : null}

        {error ?? saveError ? (
          <p className="mt-3 text-sm text-danger">{error ?? saveError}</p>
        ) : null}

        <div ref={endRef} />
      </div>

      {turns.length === 1 && drafts.length === 0 ? (
        <div className="flex flex-wrap gap-2">
          {(readOnly ? EXAMPLES_READONLY : EXAMPLES).map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => void send(ex)}
              className="rounded-full border border-border px-3 py-1.5 text-xs text-muted transition-colors hover:border-accent hover:text-ink"
            >
              {ex}
            </button>
          ))}
        </div>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
        className="flex items-end gap-2"
      >
        <Textarea
          aria-label="Nhắn cho trợ lý"
          rows={2}
          value={text}
          disabled={thinking}
          placeholder={
            readOnly
              ? "Hỏi mình về số liệu trong sổ…"
              : claude
                ? "Kể bạn vừa chi gì, hoặc hỏi về số liệu…"
                : "Kể bạn vừa chi gì… (chưa cắm API key nên mình hiểu kiểu “tên món + số tiền”)"
          }
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter gửi, Shift+Enter xuống dòng — thói quen của mọi app nhắn tin.
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(text);
            }
          }}
          className="flex-1 resize-none"
        />
        <Button type="submit" variant="primary" disabled={thinking || text.trim() === ""}>
          Gửi
        </Button>
      </form>
    </div>
  );
}
