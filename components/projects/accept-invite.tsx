"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { acceptInviteAction } from "@/lib/actions/projects";

/**
 * Nút "Nhận lời mời".
 *
 * Không nhận token qua props: nó nằm trong cookie HttpOnly và chỉ máy chủ đọc
 * được. Đưa token xuống client là đưa nó vào HTML của trang, vào bộ nhớ đệm
 * của trình duyệt, và vào tầm với của mọi script chạy trên trang.
 */
export function AcceptInvite() {
  const router = useRouter();
  const { pending, error, run } = useAction();
  const [xong, setXong] = useState<string | null>(null);

  if (xong) {
    return (
      <p className="mt-5 text-sm">
        Đã vào <b className="font-medium">{xong}</b>. Đang mở sổ…
      </p>
    );
  }

  return (
    <>
      {error ? (
        <p role="alert" className="mt-3 text-xs text-danger">
          {error}
        </p>
      ) : null}
      <Button
        variant="primary"
        disabled={pending}
        className="mt-5 w-full justify-center"
        onClick={() =>
          void run(acceptInviteAction, (data) => {
            setXong(data?.projectName ?? "dự án");
            router.push("/");
          })
        }
      >
        {pending ? "Đang nhận…" : "Nhận lời mời"}
      </Button>
    </>
  );
}
