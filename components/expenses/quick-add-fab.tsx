"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { QuickAddDialog } from "./quick-add-dialog";
import { ReceiptDialog } from "./receipt-dialog";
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
  // Đọc ảnh biên lai đi chung đường với nút này, nhưng là hộp thoại riêng:
  // phần đọc ảnh nằm trong `lib/receipt/` và không biết gì về nút nào gọi nó,
  // nên đợt sau trang trợ lý cắm vào cũng không phải đụng tới đây.
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [refData, setRefData] = useState<RefData | null>(null);

  useEffect(() => {
    if ((!open && !receiptOpen) || refData) return;
    let cancelled = false;
    void fetch("/api/ref-data")
      .then((r) => r.json() as Promise<RefData>)
      .then((d) => {
        if (!cancelled) setRefData(d);
      });
    return () => {
      cancelled = true;
    };
  }, [open, receiptOpen, refData]);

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
          /* Đặt theo --tabbar-h nên không bao giờ bị thanh tab che, kể cả
             trên iPhone có vạch home. Tách khỏi nền bằng một vòng viền
             màu nền trang chứ không phải bóng đổ. */
          className="no-print fixed right-4 bottom-[calc(var(--tabbar-h)+0.75rem)] z-30 grid h-14 w-14 place-items-center rounded-full bg-accent text-accent-ink ring-[3px] ring-bg transition-colors duration-150 hover:opacity-90 md:right-8 md:bottom-8"
        >
          <Icon name="plus" size={26} strokeWidth={1.8} />
        </button>
      )}
      {open ? (
        <QuickAddDialog
          refData={refData}
          onClose={() => setOpen(false)}
          onPickReceipt={() => {
            setOpen(false);
            setReceiptOpen(true);
          }}
        />
      ) : null}
      {receiptOpen ? (
        <ReceiptDialog refData={refData} onClose={() => setReceiptOpen(false)} />
      ) : null}
    </>
  );
}
