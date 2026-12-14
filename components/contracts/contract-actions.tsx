"use client";

import { useState } from "react";
import { useAction } from "@/components/use-action";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { parseMoneyInput } from "@/lib/parse/money";
import { formatVnd } from "@/lib/format";
import {
  markContractDefaulted,
  payMilestone,
  recordRecovery,
  settleVariation,
} from "@/lib/actions/contracts";
import { OwnerOnly } from "@/components/read-only";

export interface ContractActionData {
  contractId: string;
  terminated: boolean;
  itemOptions: { id: string; code: string; name: string }[];
  defaultItemId: string | null;
  milestones: { id: string; name: string; planned: number; paid: number; kind: string }[];
  variations: { id: string; name: string; value: number; paid: number; settled: boolean }[];
}

type Mode = "pay" | "settle" | "default" | "recovery" | null;

export function ContractActions({ data }: { data: ContractActionData }) {
  const [mode, setMode] = useState<Mode>(null);

  return (
    <OwnerOnly>
      <div className="flex flex-wrap gap-2">
        {data.terminated ? (
          <Button variant="primary" onClick={() => setMode("recovery")}>
            Ghi thu hồi
          </Button>
        ) : (
          <>
            <Button variant="primary" onClick={() => setMode("pay")}>
              Ghi thanh toán mốc
            </Button>
            {data.variations.some((v) => !v.settled) ? (
              <Button variant="secondary" onClick={() => setMode("settle")}>
                Quyết toán phát sinh
              </Button>
            ) : null}
            <Button variant="danger" onClick={() => setMode("default")}>
              Đánh dấu vỡ hợp đồng
            </Button>
          </>
        )}
      </div>

      {mode === "pay" ? <PayDialog data={data} onClose={() => setMode(null)} /> : null}
      {mode === "settle" ? <SettleDialog data={data} onClose={() => setMode(null)} /> : null}
      {mode === "default" ? <DefaultDialog data={data} onClose={() => setMode(null)} /> : null}
      {mode === "recovery" ? <RecoveryDialog data={data} onClose={() => setMode(null)} /> : null}
    </OwnerOnly>
  );
}

/** Ghi thanh toán mốc, tự điền số kế hoạch; phân bổ được sang phát sinh. */
function PayDialog({ data, onClose }: { data: ContractActionData; onClose: () => void }) {
  const { pending, error, setError, run } = useAction();

  const next = data.milestones.find((m) => m.paid < m.planned) ?? data.milestones[0];
  const [milestoneId, setMilestoneId] = useState(next?.id ?? "");
  const suggested = next ? next.planned - next.paid : 0;

  const [amountText, setAmountText] = useState(String(suggested));
  const [milestoneShare, setMilestoneShare] = useState(String(suggested));
  const [variationId, setVariationId] = useState("");
  const [variationShare, setVariationShare] = useState("");
  const [itemId, setItemId] = useState(data.defaultItemId ?? data.itemOptions[0]?.id ?? "");
  const [description, setDescription] = useState(next ? next.name : "Thanh toán hợp đồng");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const amount = Number(parseMoneyInput(amountText) ?? 0n);
  const mShare = Number(parseMoneyInput(milestoneShare) ?? 0n);
  const vShare = variationId ? Number(parseMoneyInput(variationShare) ?? 0n) : 0;
  const allocTotal = mShare + vShare;

  function pickMilestone(id: string) {
    setMilestoneId(id);
    const m = data.milestones.find((x) => x.id === id);
    if (!m) return;
    const remain = Math.max(0, m.planned - m.paid);
    setAmountText(String(remain));
    setMilestoneShare(String(remain));
    setDescription(m.name);
  }

  function submit() {
    const allocations: {
      milestoneId?: string | null;
      variationId?: string | null;
      amount: number;
    }[] = [{ milestoneId, amount: mShare }];
    if (variationId && vShare > 0) allocations.push({ variationId, amount: vShare });

    void run(
      () =>
        payMilestone({
          contractId: data.contractId,
          description,
          date,
          amount,
          itemId,
          allocations,
        }),
      () => onClose(),
    );
  }

  return (
    <Drawer open onClose={onClose} title="Ghi thanh toán mốc" wide>
      <div className="space-y-4">
        <div>
          <Label htmlFor="pm-ms">Mốc thanh toán</Label>
          <Select id="pm-ms" value={milestoneId} onChange={(e) => pickMilestone(e.target.value)}>
            {data.milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} — kế hoạch {formatVnd(m.planned)}
                {m.paid > 0 ? ` (đã trả ${formatVnd(m.paid)})` : ""}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="pm-amount">Tổng khoản chi</Label>
            <Input
              id="pm-amount"
              className="num"
              inputMode="numeric"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
            />
            <p className="mt-1 text-xs text-muted">{formatVnd(amount)}</p>
          </div>
          <div>
            <Label htmlFor="pm-date">Ngày</Label>
            <Input id="pm-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <div className="rounded-xl border border-border p-3">
          <p className="mb-2 text-xs font-medium text-muted">
            Phân bổ khoản chi (vd. đợt 2 = 162tr cho mốc + 30tr cho phát sinh móng)
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="pm-mshare">Vào mốc</Label>
              <Input
                id="pm-mshare"
                className="num"
                inputMode="numeric"
                value={milestoneShare}
                onChange={(e) => setMilestoneShare(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pm-var">Vào phát sinh</Label>
              <Select
                id="pm-var"
                value={variationId}
                onChange={(e) => setVariationId(e.target.value)}
              >
                <option value="">— Không —</option>
                {data.variations.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
              {variationId ? (
                <Input
                  className="num mt-2"
                  inputMode="numeric"
                  placeholder="Số tiền cho phát sinh"
                  aria-label="Số tiền cho phát sinh"
                  value={variationShare}
                  onChange={(e) => setVariationShare(e.target.value)}
                />
              ) : null}
            </div>
          </div>
          <p className="num mt-2 text-xs text-muted">
            Đã phân bổ {formatVnd(allocTotal)} / {formatVnd(amount)}
            {allocTotal > amount ? " — vượt quá khoản chi" : ""}
            {allocTotal < amount ? ` — còn ${formatVnd(amount - allocTotal)} chưa gán đích` : ""}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="pm-item">Ghi vào hạng mục</Label>
            <Select id="pm-item" value={itemId} onChange={(e) => setItemId(e.target.value)}>
              {data.itemOptions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.code} {i.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="pm-desc">Diễn giải</Label>
            <Input
              id="pm-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex gap-2">
          <Button
            variant="primary"
            onClick={submit}
            disabled={pending || amount <= 0 || allocTotal > amount || !itemId}
          >
            {pending ? "Đang ghi…" : "Ghi thanh toán"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

function SettleDialog({ data, onClose }: { data: ContractActionData; onClose: () => void }) {
  const { pending, error, setError, run } = useAction();
  const open = data.variations.filter((v) => !v.settled);
  const [variationId, setVariationId] = useState(open[0]?.id ?? "");
  const current = open.find((v) => v.id === variationId);
  const [text, setText] = useState(String(current?.value ?? 0));

  return (
    <Drawer open onClose={onClose} title="Quyết toán phát sinh">
      <div className="space-y-4">
        <div>
          <Label htmlFor="sv-var">Phát sinh</Label>
          <Select
            id="sv-var"
            value={variationId}
            onChange={(e) => {
              setVariationId(e.target.value);
              const v = open.find((x) => x.id === e.target.value);
              setText(String(v?.value ?? 0));
            }}
          >
            {open.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} — ước tính {formatVnd(v.value)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="sv-amount">Số quyết toán</Label>
          <Input
            id="sv-amount"
            className="num"
            inputMode="numeric"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted">
            {formatVnd(Number(parseMoneyInput(text) ?? 0n))} — thay cho số ước tính, không cộng thêm.
          </p>
        </div>
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button
            variant="primary"
            disabled={pending || !variationId}
            onClick={() =>
              void run(() => settleVariation(variationId, text), () => onClose())
            }
          >
            {pending ? "Đang lưu…" : "Quyết toán"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

function DefaultDialog({ data, onClose }: { data: ContractActionData; onClose: () => void }) {
  const { pending, error, setError, run } = useAction();
  const [form, setForm] = useState({
    terminatedAt: new Date().toISOString().slice(0, 10),
    reportedAt: "",
    evidence: "",
    note: "",
    redoItemName: "",
    redoBudget: "",
  });

  return (
    <Drawer
      open
      onClose={onClose}
      title="Đánh dấu vỡ hợp đồng / thầu bỏ trốn"
      subtitle="Tiền đã trả sẽ được tính là thất thoát; phần còn phải trả về 0."
      wide
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="dc-term">Ngày chấm dứt</Label>
            <Input
              id="dc-term"
              type="date"
              value={form.terminatedAt}
              onChange={(e) => setForm({ ...form, terminatedAt: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="dc-report">Ngày trình báo</Label>
            <Input
              id="dc-report"
              type="date"
              value={form.reportedAt}
              onChange={(e) => setForm({ ...form, reportedAt: e.target.value })}
            />
          </div>
        </div>

        <div>
          <Label htmlFor="dc-ev">Bằng chứng đã lưu</Label>
          <Textarea
            id="dc-ev"
            rows={3}
            placeholder="Ảnh chụp tin nhắn, sao kê chuyển khoản, hợp đồng, biên bản…"
            value={form.evidence}
            onChange={(e) => setForm({ ...form, evidence: e.target.value })}
          />
        </div>

        <div>
          <Label htmlFor="dc-note">Ghi chú</Label>
          <Textarea
            id="dc-note"
            rows={2}
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
        </div>

        <div className="rounded-xl border border-border p-3">
          <p className="mb-2 text-xs font-medium text-muted">
            Tạo hạng mục “làm lại” để theo dõi phần phải làm lại (tuỳ chọn)
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="Tên mục làm lại"
              aria-label="Tên mục làm lại"
              value={form.redoItemName}
              onChange={(e) => setForm({ ...form, redoItemName: e.target.value })}
            />
            <Input
              className="num"
              inputMode="numeric"
              placeholder="Dự toán (tuỳ chọn)"
              aria-label="Dự toán mục làm lại"
              value={form.redoBudget}
              onChange={(e) => setForm({ ...form, redoBudget: e.target.value })}
            />
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex gap-2">
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              void run(() => markContractDefaulted({
                  contractId: data.contractId,
                  terminatedAt: form.terminatedAt || null,
                  reportedAt: form.reportedAt || null,
                  evidence: form.evidence || null,
                  note: form.note || null,
                  redoItemName: form.redoItemName || null,
                  redoBudget: form.redoBudget || null,
                }), () => onClose())
            }
          >
            {pending ? "Đang lưu…" : "Xác nhận vỡ hợp đồng"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

function RecoveryDialog({ data, onClose }: { data: ContractActionData; onClose: () => void }) {
  const { pending, error, setError, run } = useAction();
  const [text, setText] = useState("");
  const [description, setDescription] = useState("Thu hồi từ thầu");
  const amount = Number(parseMoneyInput(text) ?? 0n);

  return (
    <Drawer
      open
      onClose={onClose}
      title="Ghi thu hồi"
      subtitle="Giảm cả Thất thoát lẫn Đã chi."
    >
      <div className="space-y-4">
        <div>
          <Label htmlFor="rc-amount">Số tiền thu hồi</Label>
          <Input
            id="rc-amount"
            className="num"
            inputMode="numeric"
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted">{formatVnd(amount)}</p>
        </div>
        <div>
          <Label htmlFor="rc-desc">Diễn giải</Label>
          <Input
            id="rc-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button
            variant="primary"
            disabled={pending || amount <= 0}
            onClick={() =>
              void run(() => recordRecovery(data.contractId, amount, description), () => onClose())
            }
          >
            {pending ? "Đang ghi…" : "Ghi thu hồi"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
