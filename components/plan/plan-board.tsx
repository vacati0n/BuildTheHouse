"use client";

import { useState } from "react";
import { useAction } from "@/components/use-action";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { Select } from "@/components/ui/field";
import { OwnerOnly, useReadOnly } from "@/components/read-only";
import { formatVnd, formatShort } from "@/lib/format";
import { movePlanLine, setPlanLineStatus } from "@/lib/actions/plan";
import type { ItemRef, VendorRef } from "@/lib/dto";
import { PlanLineDialog } from "./plan-line-dialog";
import { PurchaseDialog } from "./purchase-dialog";
import { cn } from "@/lib/cn";

export interface PlanLineData {
  id: string;
  phase: string;
  name: string;
  itemId: string | null;
  groupLabel: string | null;
  qty: number;
  unit: string;
  priceMid: number;
  priceSaving: number;
  deferrable: boolean;
  status: string;
  note: string | null;
  mid: number;
  saving: number;
  spent: number;
  linkedExpenseCount: number;
  counted: boolean;
}

export interface PlanPhaseData {
  phase: string;
  label: string;
  midRaw: number;
  savingRaw: number;
  mid: number;
  saving: number;
  lines: PlanLineData[];
}

export interface PlanBoardData {
  contingencyPct: number;
  midRaw: number;
  savingRaw: number;
  mid: number;
  saving: number;
  todoCount: number;
  doneCount: number;
  deferredCount: number;
  phases: PlanPhaseData[];
}

const PHASE_HINT: Record<string, string> = {
  NOW: "Mua ngay để thợ còn làm tiếp",
  INSTALL: "Đến lúc lắp thiết bị mới cần",
  MOVE_IN: "Có thể để sát ngày dọn vào",
};

export function PlanBoard({
  data,
  items,
  vendors,
}: {
  data: PlanBoardData;
  items: ItemRef[];
  vendors: VendorRef[];
}) {
  const readOnly = useReadOnly();
  const { pending, error, run } = useAction();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overPhase, setOverPhase] = useState<string | null>(null);
  const [editing, setEditing] = useState<PlanLineData | "new" | null>(null);
  const [buying, setBuying] = useState<PlanLineData | null>(null);

  function drop(phase: string, beforeId: string | null) {
    const id = dragId;
    setDragId(null);
    setOverPhase(null);
    if (!id) return;
    void run(() => movePlanLine({ id, phase: phase as "NOW", beforeId }));
  }

  return (
    <div className="space-y-6">
      <Totals data={data} />

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {data.phases.map((p) => (
          <section
            key={p.phase}
            aria-label={p.label}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              setOverPhase(p.phase);
            }}
            onDragLeave={() => setOverPhase((v) => (v === p.phase ? null : v))}
            onDrop={(e) => {
              e.preventDefault();
              drop(p.phase, null);
            }}
          >
            <Card className={cn(overPhase === p.phase && "border-accent")}>
              <CardBody>
                <header className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold">{p.label}</h2>
                    <p className="mt-0.5 text-xs text-muted">{PHASE_HINT[p.phase]}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="num text-sm font-medium" title={formatVnd(p.mid)}>
                      {formatShort(p.mid)}
                    </p>
                    <p className="num text-xs text-muted" title={formatVnd(p.saving)}>
                      tiết kiệm {formatShort(p.saving)}
                    </p>
                  </div>
                </header>

                {p.lines.length === 0 ? (
                  <div className="mt-4">
                    <Empty title="Chưa có món nào" hint="Kéo một dòng sang đây hoặc thêm mới." />
                  </div>
                ) : (
                  <ul className="mt-4 space-y-2">
                    {p.lines.map((l) => (
                      <li
                        key={l.id}
                        draggable={!readOnly}
                        onDragStart={() => setDragId(l.id)}
                        onDragEnd={() => {
                          setDragId(null);
                          setOverPhase(null);
                        }}
                        onDragOver={(e) => {
                          if (dragId && dragId !== l.id) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          drop(p.phase, l.id);
                        }}
                        className={cn(
                          "rounded-xl border border-border p-3",
                          !readOnly && "cursor-grab active:cursor-grabbing",
                          dragId === l.id && "opacity-50",
                          l.status === "DONE" && "bg-surface-2",
                        )}
                      >
                        <PlanRow
                          line={l}
                          pending={pending}
                          onEdit={() => setEditing(l)}
                          onBuy={() => setBuying(l)}
                          onStatus={(status) => void run(() => setPlanLineStatus({ id: l.id, status }))}
                        />
                      </li>
                    ))}
                  </ul>
                )}

                <OwnerOnly>
                  <div className="mt-4 border-t border-border pt-3">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditing("new")}
                      aria-label={`Thêm món vào đợt ${p.label}`}
                    >
                      + Thêm món
                    </Button>
                  </div>
                </OwnerOnly>
              </CardBody>
            </Card>
          </section>
        ))}
      </div>

      {editing ? (
        <PlanLineDialog
          line={editing === "new" ? null : editing}
          items={items}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {buying ? (
        <PurchaseDialog
          line={buying}
          items={items}
          vendors={vendors}
          onClose={() => setBuying(null)}
        />
      ) : null}
    </div>
  );
}

function PlanRow({
  line,
  pending,
  onEdit,
  onBuy,
  onStatus,
}: {
  line: PlanLineData;
  pending: boolean;
  onEdit: () => void;
  onBuy: () => void;
  onStatus: (s: "TODO" | "DONE" | "DEFERRED") => void;
}) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{line.name}</p>
          <p className="mt-0.5 text-xs text-muted">
            {line.qty} {line.unit}
            {line.groupLabel ? ` · ${line.groupLabel}` : ""}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="num text-sm" title={formatVnd(line.mid)}>
            {formatShort(line.mid)}
          </p>
          <p className="num text-xs text-muted" title={formatVnd(line.saving)}>
            {formatShort(line.saving)}
          </p>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {line.status === "DONE" ? (
          <Badge tone="accent">
            Đã mua
            {line.spent > 0 ? ` — ${formatShort(line.spent)}` : ""}
          </Badge>
        ) : null}
        {line.status === "DEFERRED" ? <Badge tone="neutral">Hoãn</Badge> : null}
        {line.status === "TODO" && line.deferrable ? (
          <Badge tone="neutral">Có thể hoãn</Badge>
        ) : null}
        {line.linkedExpenseCount > 0 ? (
          <Badge tone="neutral">{line.linkedExpenseCount} khoản chi đã gắn</Badge>
        ) : null}
        {!line.counted ? (
          <span className="text-xs text-muted">Không tính vào dự báo</span>
        ) : null}
      </div>

      {line.note ? <p className="mt-2 text-xs text-muted">{line.note}</p> : null}

      <OwnerOnly>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {line.status === "TODO" ? (
            <Button size="sm" variant="primary" onClick={onBuy} disabled={pending}>
              Đánh dấu đã mua
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onStatus("TODO")}
              disabled={pending || line.linkedExpenseCount > 0}
              title={
                line.linkedExpenseCount > 0
                  ? "Đang gắn khoản chi — gỡ liên kết ở Sổ chi trước"
                  : undefined
              }
            >
              Tính lại vào dự báo
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onEdit} disabled={pending}>
            Sửa
          </Button>
          {line.status === "TODO" ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onStatus("DEFERRED")}
              disabled={pending}
            >
              Hoãn
            </Button>
          ) : null}
          <PhaseSelect line={line} />
        </div>
      </OwnerOnly>
    </>
  );
}

/** Thay thế bàn phím cho thao tác kéo thả (mục 7 — điều hướng bằng bàn phím). */
function PhaseSelect({ line }: { line: PlanLineData }) {
  const { pending, run } = useAction();
  return (
    <>
      <label className="sr-only" htmlFor={`phase-${line.id}`}>
        Chuyển “{line.name}” sang đợt khác
      </label>
      <Select
        id={`phase-${line.id}`}
        className="h-8 w-auto py-0 text-xs"
        value={line.phase}
        disabled={pending}
        onChange={(e) =>
          void run(() =>
            movePlanLine({ id: line.id, phase: e.target.value as "NOW", beforeId: null }),
          )
        }
      >
        <option value="NOW">Đợt: Ngay bây giờ</option>
        <option value="INSTALL">Đợt: Lắp thiết bị</option>
        <option value="MOVE_IN">Đợt: Trước khi dọn vào</option>
      </Select>
    </>
  );
}

function Totals({ data }: { data: PlanBoardData }) {
  const diff = data.mid - data.saving;
  return (
    <Card>
      <CardBody>
        <div className="flex flex-wrap items-start justify-between gap-6">
          <dl className="grid flex-1 gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">Còn phải mua — tầm trung</dt>
              {/* data-plan-total: để E2E đọc đúng số, không qua dạng rút gọn. */}
              <dd
                className="num mt-0.5 text-[28px] leading-tight font-semibold"
                data-plan-total="mid"
                data-value={data.mid}
              >
                <span aria-hidden title={formatVnd(data.mid)}>
                  {formatShort(data.mid)}
                </span>
                <span className="sr-only">{formatVnd(data.mid)}</span>
              </dd>
              <dd className="num mt-0.5 text-xs text-muted">
                {formatVnd(data.midRaw)} + {data.contingencyPct}% dự phòng
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Còn phải mua — tiết kiệm</dt>
              <dd
                className="num mt-0.5 text-[28px] leading-tight font-semibold"
                data-plan-total="saving"
                data-value={data.saving}
              >
                <span aria-hidden title={formatVnd(data.saving)}>
                  {formatShort(data.saving)}
                </span>
                <span className="sr-only">{formatVnd(data.saving)}</span>
              </dd>
              <dd className="num mt-0.5 text-xs text-muted">
                {formatVnd(data.savingRaw)} + {data.contingencyPct}% dự phòng
              </dd>
            </div>
          </dl>
          <div className="text-sm">
            <p className="text-muted">Chọn mức tiết kiệm thì đỡ được</p>
            <p className="num mt-0.5 text-base font-medium text-accent">{formatVnd(diff)}</p>
            <p className="mt-3 text-xs text-muted">
              {data.todoCount} món chưa mua · {data.doneCount} đã mua · {data.deferredCount} hoãn
            </p>
            <p className="mt-1 text-xs text-muted">
              Món đã mua và món hoãn không được cộng vào dự báo.
            </p>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
