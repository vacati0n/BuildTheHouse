"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatVnd } from "@/lib/format";
import {
  applyImport,
  previewExcel,
  type ApplyReport,
  type ImportPreviewDto,
  type PreviewIssue,
} from "@/lib/actions/import";

/** Nhập Excel: chọn file → xem trước & báo lỗi dòng → chọn tab muốn ghi → ghi. */
export function ExcelImport() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewDto | null>(null);
  const [report, setReport] = useState<ApplyReport | null>(null);
  const [parts, setParts] = useState({ detail: true, ledger: true, plan: true });

  async function onPreview(file: File) {
    setBusy(true);
    setError(null);
    setReport(null);
    const form = new FormData();
    form.append("file", file);
    const res = await previewExcel(form);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      setPreview(null);
      return;
    }
    setPreview(res.data ?? null);
  }

  async function onApply() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    const res = await applyImport(preview, parts);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReport(res.data ?? null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = "";
    router.refresh();
  }

  const counts = preview
    ? {
        detail: preview.detail.length,
        ledger: preview.ledger.length,
        plan: preview.plan.length,
      }
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xlsm"
          aria-label="Chọn file Excel để nhập"
          className="text-sm file:mr-3 file:h-9 file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:text-sm file:font-medium"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onPreview(f);
          }}
        />
        {busy ? <span className="text-xs text-muted">Đang đọc file…</span> : null}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {report ? (
        <div className="rounded-xl border border-border p-3 text-sm">
          <p className="font-medium">Đã nhập xong</p>
          <p className="mt-1 text-muted">
            Thêm {report.groupsAdded} nhóm, {report.itemsAdded} hạng mục, {report.expensesAdded}{" "}
            khoản chi, {report.planAdded} dòng kế hoạch; cập nhật {report.itemsUpdated} hạng mục
            {report.skipped > 0 ? `; bỏ qua ${report.skipped} dòng` : ""}.
          </p>
        </div>
      ) : null}

      {preview && counts ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {preview.sheetsFound.map((s) => (
              <Badge key={s} tone="accent">
                {s}
              </Badge>
            ))}
            {preview.sheetsMissing.map((s) => (
              <Badge key={s} tone="warning">
                Không thấy tab {s}
              </Badge>
            ))}
            {preview.errorCount > 0 ? (
              <Badge tone="danger">{preview.errorCount} dòng lỗi — sẽ bỏ qua</Badge>
            ) : null}
            {preview.warningCount > 0 ? (
              <Badge tone="warning">{preview.warningCount} cảnh báo</Badge>
            ) : null}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Ghi những tab nào?</legend>
            <Check
              label={`Chi tiết — ${counts.detail} dòng nhóm/hạng mục`}
              checked={parts.detail}
              onChange={(v) => setParts({ ...parts, detail: v })}
            />
            <Check
              label={`Sổ chi lẻ — ${counts.ledger} khoản chi`}
              checked={parts.ledger}
              onChange={(v) => setParts({ ...parts, ledger: v })}
            />
            <Check
              label={`Kế hoạch mua — ${counts.plan} món`}
              checked={parts.plan}
              onChange={(v) => setParts({ ...parts, plan: v })}
            />
          </fieldset>

          {parts.detail && counts.detail > 0 ? (
            <PreviewTable
              title="Chi tiết"
              head={["Dòng", "Mã", "Tên", "Dự toán", "Phát sinh", "Ghi chú / lỗi"]}
              rows={preview.detail.slice(0, 50).map((r) => ({
                key: `d${r.line}`,
                issues: r.issues,
                cells: [
                  String(r.line),
                  r.code,
                  r.isGroup ? r.name : `    ${r.name}`,
                  r.budget === null ? "" : formatVnd(r.budget),
                  r.variation === null ? "" : formatVnd(r.variation),
                  r.note ?? "",
                ],
              }))}
              more={counts.detail - Math.min(50, counts.detail)}
            />
          ) : null}

          {parts.ledger && counts.ledger > 0 ? (
            <PreviewTable
              title="Sổ chi lẻ"
              head={["Dòng", "Mã mục", "Diễn giải", "Số tiền", "NCC", "Ghi chú / lỗi"]}
              rows={preview.ledger.slice(0, 50).map((r) => ({
                key: `l${r.line}`,
                issues: r.issues,
                cells: [
                  String(r.line),
                  r.itemCode ?? "—",
                  r.description,
                  r.amount === null ? "Chưa có giá" : formatVnd(r.amount),
                  r.vendor ?? "",
                  r.unpaid ? "Chưa trả" : "",
                ],
              }))}
              more={counts.ledger - Math.min(50, counts.ledger)}
            />
          ) : null}

          {parts.plan && counts.plan > 0 ? (
            <PreviewTable
              title="Kế hoạch mua"
              head={["Dòng", "Đợt", "Món", "SL", "Tầm trung", "Tiết kiệm"]}
              rows={preview.plan.slice(0, 50).map((r) => ({
                key: `p${r.line}`,
                issues: r.issues,
                cells: [
                  String(r.line),
                  PHASE_WORD[r.phase] ?? r.phase,
                  r.name,
                  `${r.qty} ${r.unit}`,
                  r.priceMid === null ? "" : formatVnd(r.priceMid),
                  r.priceSaving === null ? "" : formatVnd(r.priceSaving),
                ],
              }))}
              more={counts.plan - Math.min(50, counts.plan)}
            />
          ) : null}

          <div className="flex gap-2">
            <Button
              variant="primary"
              disabled={busy || (!parts.detail && !parts.ledger && !parts.plan)}
              onClick={() => void onApply()}
            >
              {busy ? "Đang ghi…" : "Ghi vào dữ liệu"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPreview(null);
                if (fileRef.current) fileRef.current.value = "";
              }}
            >
              Huỷ
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const PHASE_WORD: Record<string, string> = {
  NOW: "Ngay bây giờ",
  INSTALL: "Lắp thiết bị",
  MOVE_IN: "Trước khi dọn vào",
};

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function PreviewTable({
  title,
  head,
  rows,
  more,
}: {
  title: string;
  head: string[];
  rows: { key: string; cells: string[]; issues: PreviewIssue[] }[];
  more: number;
}) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted">
              {head.map((h) => (
                <th key={h} className="px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
              <th className="px-3 py-2 font-medium">Vấn đề</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const err = r.issues.find((i) => i.level === "error");
              const warn = r.issues.find((i) => i.level === "warning");
              return (
                <tr key={r.key} className={err ? "bg-danger-soft/40" : undefined}>
                  {r.cells.map((c, i) => (
                    <td key={i} className="px-3 py-1.5 align-top whitespace-pre">
                      {c}
                    </td>
                  ))}
                  <td className="px-3 py-1.5 align-top">
                    {err || warn ? (
                      <span className={err ? "text-danger" : "text-warning"}>
                        {(err ?? warn)?.message}
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {more > 0 ? (
        <p className="mt-1 text-xs text-muted">… và {more} dòng nữa, sẽ ghi hết khi bấm Ghi.</p>
      ) : null}
    </div>
  );
}
