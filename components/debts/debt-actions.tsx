"use client";

import { useState } from "react";
import { useAction } from "@/components/use-action";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { parseMoneyInput } from "@/lib/parse/money";
import { formatVnd } from "@/lib/format";
import { closeVendorBook, payVendorDebt } from "@/lib/actions/debts";
import { OwnerOnly } from "@/components/read-only";

export interface VendorDebtData {
  vendorId: string;
  name: string;
  taken: number;
  paid: number;
  owed: number;
  estimateTotal: number;
  pendingPriceCount: number;
  unpaid: { id: string; description: string; amount: number }[];
}

export function DebtActions({ data }: { data: VendorDebtData }) {
  const [mode, setMode] = useState<"close" | "pay" | null>(null);
  return (
    <OwnerOnly>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => setMode("close")}>
          Chốt sổ
        </Button>
        <Button size="sm" variant="primary" onClick={() => setMode("pay")} disabled={data.owed <= 0}>
          Thanh toán
        </Button>
      </div>
      {mode === "close" ? <CloseDialog data={data} onClose={() => setMode(null)} /> : null}
      {mode === "pay" ? <PayDialog data={data} onClose={() => setMode(null)} /> : null}
    </OwnerOnly>
  );
}

function CloseDialog({ data, onClose }: { data: VendorDebtData; onClose: () => void }) {
  const { pending, error, setError, run } = useAction();
  const [text, setText] = useState("");
  const total = Number(parseMoneyInput(text) ?? 0n);
  const newOwed = total > 0 ? total - data.paid : null;

  return (
    <Drawer
      open
      onClose={onClose}
      title={`Chốt sổ — ${data.name}`}
      subtitle="Nhập tổng thật đã lấy hàng. Dòng tạm tính sẽ được THAY, không cộng thêm."
    >
      <div className="space-y-4">
        <dl className="space-y-2 rounded-xl border border-border p-3 text-sm">
          <Row label="Đã lấy (đang ghi nhận)" value={formatVnd(data.taken)} />
          <Row label="Đã trả" value={formatVnd(data.paid)} />
          <Row label="Đang ghi là còn nợ" value={formatVnd(data.owed)} />
          {data.estimateTotal > 0 ? (
            <Row label="Trong đó tạm tính" value={formatVnd(data.estimateTotal)} tone="warning" />
          ) : null}
          {data.pendingPriceCount > 0 ? (
            <Row label="Khoản chưa có giá" value={`${data.pendingPriceCount} khoản`} tone="warning" />
          ) : null}
        </dl>

        <div>
          <Label htmlFor="cb-total">Tổng thật đã lấy hàng</Label>
          <Input
            id="cb-total"
            className="num"
            inputMode="numeric"
            autoFocus
            placeholder="vd. 62 triệu"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {total > 0 ? (
            <p className="mt-2 text-xs text-muted">
              Chốt <span className="num">{formatVnd(total)}</span> → còn nợ{" "}
              <span className="num font-medium text-warning">{formatVnd(newOwed ?? 0)}</span> (= tổng
              thật − đã trả {formatVnd(data.paid)}).
              {newOwed !== null && newOwed !== data.owed ? (
                <>
                  {" "}
                  Chênh lệch so với số đang ghi:{" "}
                  <span className="num">{formatVnd(newOwed - data.owed)}</span>.
                </>
              ) : null}
            </p>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex gap-2">
          <Button
            variant="primary"
            disabled={pending || total <= 0}
            onClick={() =>
              void run(() => closeVendorBook({ vendorId: data.vendorId, realTotal: total }), () => onClose())
            }
          >
            {pending ? "Đang chốt…" : "Chốt sổ"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

function PayDialog({ data, onClose }: { data: VendorDebtData; onClose: () => void }) {
  const { pending, error, setError, run } = useAction();
  const [expenseId, setExpenseId] = useState("");
  const [text, setText] = useState(String(data.owed));
  const amount = Number(parseMoneyInput(text) ?? 0n);

  return (
    <Drawer open onClose={onClose} title={`Thanh toán — ${data.name}`}>
      <div className="space-y-4">
        <div>
          <Label htmlFor="pd-exp">Trả cho khoản</Label>
          <Select
            id="pd-exp"
            value={expenseId}
            onChange={(e) => {
              setExpenseId(e.target.value);
              const x = data.unpaid.find((u) => u.id === e.target.value);
              setText(String(x ? x.amount : data.owed));
            }}
          >
            <option value="">Toàn bộ công nợ (trả dần từ khoản cũ nhất)</option>
            {data.unpaid.map((u) => (
              <option key={u.id} value={u.id}>
                {u.description} — {formatVnd(u.amount)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="pd-amount">Số tiền trả</Label>
          <Input
            id="pd-amount"
            className="num"
            inputMode="numeric"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted">
            {formatVnd(amount)} — còn nợ sau khi trả {formatVnd(Math.max(0, data.owed - amount))}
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
            disabled={pending || amount <= 0}
            onClick={() =>
              void run(() => payVendorDebt({
                  vendorId: data.vendorId,
                  amount,
                  expenseId: expenseId || null,
                }), () => onClose())
            }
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

function Row({ label, value, tone }: { label: string; value: string; tone?: "warning" }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className={`num ${tone === "warning" ? "text-warning" : ""}`}>{value}</dd>
    </div>
  );
}
