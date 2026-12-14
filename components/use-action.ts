"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import type { ActionResult } from "@/lib/actions/shared";

/**
 * Chạy một Server Action rồi LÀM MỚI dữ liệu đang hiển thị.
 *
 * Mục 7 — "Đúng số là ưu tiên số 1": sau mỗi thao tác ghi, màn hình phải thấy
 * số mới ngay. `router.refresh()` được gọi NGOÀI transition của React; gọi bên
 * trong `startTransition(async …)` có lúc bị bỏ qua nên số cũ vẫn nằm trên màn hình.
 */
export function useAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async <T,>(
      action: () => Promise<ActionResult<T>>,
      onSuccess?: (data: T | undefined) => void,
    ): Promise<boolean> => {
      setError(null);
      setPending(true);
      try {
        const res = await action();
        if (!res.ok) {
          setError(res.error);
          return false;
        }
        // Làm mới TRƯỚC khi gọi onSuccess: onSuccess thường đóng hộp thoại, và
        // `router.refresh()` phát đi từ một component vừa bị gỡ sẽ bị bỏ qua,
        // khiến màn hình vẫn hiển thị số cũ.
        router.refresh();
        onSuccess?.(res.data);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Có lỗi xảy ra, thử lại nhé.");
        return false;
      } finally {
        setPending(false);
      }
    },
    [router],
  );

  return { pending, error, setError, run };
}
