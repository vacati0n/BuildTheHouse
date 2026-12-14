"use client";

import { useState } from "react";
import { formatDate, formatVnd } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Empty } from "@/components/ui/empty";
import { useReadOnly } from "@/components/read-only";
import { ExpenseDialog } from "./expense-dialog";
import type { ExpenseRow } from "./types";
import type { RefData } from "@/lib/dto";

export function ExpenseTable({
  rows,
  refData,
  totals,
  totalInProject,
}: {
  rows: ExpenseRow[];
  refData: RefData;
  totals: { paid: number; debt: number; noPrice: number };
  /** Tổng số khoản chi của dự án, không tính bộ lọc. */
  totalInProject: number;
}) {
  const readOnly = useReadOnly();
  const [editing, setEditing] = useState<ExpenseRow | null>(null);

  if (rows.length === 0) {
    // Sổ trống và sổ bị lọc hết là hai chuyện khác nhau: đổ cho bộ lọc khi
    // người dùng chưa nhập gì chỉ làm họ đi tìm cái bộ lọc không tồn tại.
    const neverEntered = totalInProject === 0;
    return (
      <div className="card">
        <Empty
          title={neverEntered ? "Chưa có khoản chi nào" : "Không có khoản chi nào khớp bộ lọc"}
          hint={
            neverEntered
              ? "Bấm nút + (hoặc phím N) để nhập khoản chi đầu tiên. Dán được nhiều dòng một lúc."
              : "Thử xoá bớt bộ lọc, hoặc bấm nút + để thêm khoản chi mới."
          }
        />
      </div>
    );
  }

  return (
    <>
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Sổ chi — {rows.length} khoản theo bộ lọc hiện tại
            </caption>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th scope="col" className="px-4 py-3 font-medium">Ngày</th>
                <th scope="col" className="px-4 py-3 font-medium">Diễn giải</th>
                <th scope="col" className="px-4 py-3 font-medium">Hạng mục</th>
                <th scope="col" className="px-4 py-3 font-medium">Nhà cung cấp</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Số tiền</th>
                <th scope="col" className="px-4 py-3 font-medium">
                  <span className="sr-only">Trạng thái</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  tabIndex={readOnly ? -1 : 0}
                  onClick={() => !readOnly && setEditing(r)}
                  onKeyDown={(e) => {
                    if (!readOnly && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      setEditing(r);
                    }
                  }}
                  className={`border-b border-border last:border-0 transition-colors ${
                    readOnly ? "" : "cursor-pointer hover:bg-surface-2"
                  }`}
                >
                  <td className="num whitespace-nowrap px-4 py-3 text-xs text-muted">
                    {formatDate(r.date)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="block max-w-[32ch] truncate md:max-w-[48ch]">
                      {r.description}
                    </span>
                    {r.note ? (
                      <span className="mt-0.5 block max-w-[32ch] truncate text-xs text-muted md:max-w-[48ch]">
                        {r.note}
                      </span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                    <span className="num">{r.itemCode}</span> {r.itemName}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                    {r.vendorName ?? "—"}
                  </td>
                  <td
                    className={`num whitespace-nowrap px-4 py-3 text-right tabular-nums ${
                      r.amount === null
                        ? "text-warning"
                        : r.kind === "RECOVERY"
                          ? "text-accent"
                          : r.status === "UNPAID"
                            ? "text-warning"
                            : ""
                    }`}
                  >
                    {r.amount === null ? "Chưa có giá" : formatVnd(r.amount)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className="flex flex-wrap gap-1">
                      {r.status === "UNPAID" && r.amount !== null ? (
                        <Badge tone="warning">Chưa TT</Badge>
                      ) : null}
                      {r.isDeposit ? <Badge tone="accent">Cọc</Badge> : null}
                      {r.isEstimate ? <Badge tone="warning">Tạm tính</Badge> : null}
                      {r.kind === "RECOVERY" ? <Badge tone="accent">Thu hồi</Badge> : null}
                      {r.linkedLabel ? <Badge>{r.linkedLabel}</Badge> : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-surface-2 text-sm font-medium">
                <td className="px-4 py-3" colSpan={4}>
                  Tổng theo bộ lọc · {rows.length} khoản
                  {totals.noPrice > 0 ? ` · ${totals.noPrice} chưa có giá` : ""}
                </td>
                <td className="num px-4 py-3 text-right">{formatVnd(totals.paid)}</td>
                <td className="px-4 py-3 text-xs font-normal text-warning">
                  {totals.debt > 0 ? `Nợ ${formatVnd(totals.debt)}` : ""}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {editing ? (
        <ExpenseDialog
          row={editing}
          refData={refData}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}
