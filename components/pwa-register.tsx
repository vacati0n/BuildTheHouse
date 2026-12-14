"use client";

import { useEffect } from "react";

/**
 * Đăng ký service worker (mục 6.9). Chỉ chạy ở bản production: ở chế độ phát
 * triển, service worker sẽ giữ lại bundle cũ và làm rối việc sửa code.
 */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const onLoad = () => {
      void navigator.serviceWorker.register("/sw.js").catch(() => {
        // Không đăng ký được thì ứng dụng vẫn chạy bình thường, chỉ là không offline.
      });
    };
    window.addEventListener("load", onLoad);
    return () => window.removeEventListener("load", onLoad);
  }, []);
  return null;
}
