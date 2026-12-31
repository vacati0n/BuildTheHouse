"use client";

import { useMemo, useState } from "react";
import type { ItemRef } from "@/lib/dto";
import { locHangMuc } from "@/lib/loc-hang-muc";
import { cn } from "@/lib/cn";

/** Ô chọn hạng mục có tìm kiếm không dấu — dùng lại ở nhiều màn hình. */
export function ItemPicker({
  items,
  value,
  onChange,
  placeholder = "Chọn hạng mục…",
  id,
  invalid,
}: {
  items: ItemRef[];
  value: string | null;
  onChange: (itemId: string) => void;
  placeholder?: string;
  id?: string;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = items.find((i) => i.id === value) ?? null;

  const { hien: filtered, biCat } = useMemo(() => locHangMuc(items, query), [items, query]);

  return (
    <div className="relative">
      <button
        id={id}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={cn(
          "h-10 w-full truncate rounded-lg border bg-surface px-3 text-left text-sm transition-colors",
          invalid ? "border-warning" : "border-border",
          selected ? "text-ink" : "text-muted",
        )}
      >
        {selected ? `${selected.code} ${selected.name}` : placeholder}
      </button>

      {open ? (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="absolute z-20 mt-1 max-h-72 w-full min-w-[260px] overflow-hidden rounded-lg border border-border bg-surface shadow-lg">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm hạng mục (gõ không dấu cũng được)"
              className="w-full border-b border-border bg-surface px-3 py-2 text-sm outline-none"
            />
            <ul role="listbox" className="max-h-60 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <li className="px-3 py-3 text-xs text-muted">Không tìm thấy hạng mục nào.</li>
              ) : (
                filtered.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={i.id === value}
                      onClick={() => {
                        onChange(i.id);
                        setOpen(false);
                        setQuery("");
                      }}
                      className={cn(
                        "flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2",
                        i.id === value && "bg-accent-soft text-accent",
                      )}
                    >
                      <span className="num w-12 shrink-0 text-xs text-muted">{i.code}</span>
                      <span className="truncate">{i.name}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
            {biCat > 0 ? (
              <p className="border-t border-border px-3 py-2 text-xs text-muted">
                Còn {biCat} mục nữa — gõ để tìm.
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
