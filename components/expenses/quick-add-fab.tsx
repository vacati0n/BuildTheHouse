"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { QuickAddDialog } from "./quick-add-dialog";
import type { RefData } from "@/lib/dto";

/**
 * Nút "+" nổi cố định — mục 7: nhập 1 khoản ≤ 3 lần chạm sau khi mở app.
 * Dữ liệu tham chiếu chỉ tải khi mở lần đầu để trang nhẹ.
 */

/**
 * Trang nào tự nó đã là một cách thêm khoản chi thì ẩn nút nổi đi — ở /chat nó
 * vừa thừa vừa che mất ô gửi tin nhắn trên màn hình hẹp. Phím tắt N vẫn chạy.
 */
const HIDE_FAB_ON = ["/chat"];

export function QuickAddFab() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [refData, setRefData] = useState<RefData | null>(null);

  useEffect(() => {
    if (!open || refData) return;
    let cancelled = false;
    void fetch("/api/ref-data")
      .then((r) => r.json() as Promise<RefData>)
      .then((d) => {
        if (!cancelled) setRefData(d);
      });
    return () => {
      cancelled = true;
    };
  }, [open, refData]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;
      if (!typing && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const hideFab = HIDE_FAB_ON.includes(pathname);

  return (
    <>
      {hideFab ? null : (
        <button
          onClick={() => setOpen(true)}
          aria-label="Thêm khoản chi (phím tắt N)"
          className="no-print fixed bottom-[76px] right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-accent text-2xl text-accent-ink shadow-lg transition-transform duration-150 hover:scale-105 active:scale-95 md:bottom-8 md:right-8"
        >
          <span aria-hidden="true">+</span>
        </button>
      )}
      {open ? (
        <QuickAddDialog refData={refData} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
