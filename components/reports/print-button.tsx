"use client";

import { Button } from "@/components/ui/button";

/** In hoặc "Lưu thành PDF" bằng hộp thoại in của trình duyệt. */
export function PrintButton() {
  return (
    <Button variant="primary" onClick={() => window.print()}>
      In / Lưu PDF
    </Button>
  );
}
