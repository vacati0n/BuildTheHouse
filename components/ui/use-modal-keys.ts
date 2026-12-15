"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Mục 7 — đi hết được bằng bàn phím.
 *
 * Khoá tiêu điểm trong hộp thoại, đóng bằng Esc, khoá cuộn nền, và trả tiêu điểm
 * về chỗ cũ khi đóng. Tách riêng để Drawer và hộp Nhập nhanh dùng chung một cách
 * cư xử — trước đó hộp Nhập nhanh không đóng được bằng Esc.
 *
 * `onClose` được giữ trong ref: nơi gọi thường truyền một hàm viết thẳng tại chỗ
 * (`onClose={() => setOpen(false)}`), nên nó đổi danh tính mỗi lần render. Nếu
 * đưa thẳng vào mảng phụ thuộc thì effect gỡ rồi gắn lại listener sau MỖI lần
 * render, và lần dọn dẹp nào cũng trả tiêu điểm về nút cũ — tiêu điểm bị giật ra
 * khỏi hộp thoại, có lúc nuốt luôn phím Esc.
 */
export function useModalKeys(
  open: boolean,
  panelRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;

      const nodes = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!nodes || nodes.length === 0) return;
      const first = nodes[0]!;
      const last = nodes[nodes.length - 1]!;

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, panelRef]);
}
