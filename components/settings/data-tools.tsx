"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { restoreFromJson } from "@/lib/actions/import";

const PHRASE = "XOA VA KHOI PHUC";

export function DataTools() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  async function onRestore() {
    if (!file) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    form.append("confirm", confirm.trim().toUpperCase());
    const res = await restoreFromJson(form);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDone(res.data?.total ?? 0);
    setOpen(false);
    setConfirm("");
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <a
        href="/api/export/backup"
        className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink hover:opacity-90"
      >
        Tải bản sao lưu (.json)
      </a>

      {done !== null ? (
        <p className="text-sm text-accent">Đã khôi phục {done} dòng dữ liệu.</p>
      ) : null}

      <div className="rounded-xl border border-danger-soft bg-danger-soft/30 p-3">
        <h3 className="text-sm font-medium text-danger">Khôi phục từ bản sao lưu</h3>
        <p className="mt-1 text-xs text-muted">
          Thao tác này <strong>xoá sạch</strong> dữ liệu hiện có rồi ghi lại từ file. Không hoàn
          tác được — hãy tải một bản sao lưu mới trước khi làm.
        </p>

        {!open ? (
          <Button size="sm" variant="secondary" className="mt-3" onClick={() => setOpen(true)}>
            Tôi muốn khôi phục
          </Button>
        ) : (
          <div className="mt-3 space-y-3">
            <div>
              <Label htmlFor="rs-file">Chọn file sao lưu</Label>
              <input
                id="rs-file"
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="text-sm file:mr-3 file:h-9 file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:text-sm file:font-medium"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div>
              <Label htmlFor="rs-confirm">
                Gõ <span className="font-mono">{PHRASE}</span> để xác nhận
              </Label>
              <Input
                id="rs-confirm"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder={PHRASE}
              />
            </div>
            {error ? (
              <p role="alert" className="text-xs text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="danger"
                disabled={busy || !file || confirm.trim().toUpperCase() !== PHRASE}
                onClick={() => void onRestore()}
              >
                {busy ? "Đang khôi phục…" : "Xoá và khôi phục"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setOpen(false);
                  setConfirm("");
                  setError(null);
                }}
              >
                Huỷ
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
