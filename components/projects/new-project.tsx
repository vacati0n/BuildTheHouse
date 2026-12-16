"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Hint, Input, Label } from "@/components/ui/field";
import { formatVnd } from "@/lib/format";
import { parseMoneyInput } from "@/lib/parse/money";
import { createProjectAction } from "@/lib/actions/projects";

/**
 * Mở một cuốn sổ mới.
 *
 * Ô ngân sách đi qua `parseMoneyInput` giống hệt ô nhập khoản chi, nên "2,5 tỷ"
 * và "2500000000" ra cùng một số. Dòng `formatVnd` ngay dưới là chỗ người ta
 * soát lại trước khi bấm — nhập thiếu một số 0 vào ngân sách thì mọi cảnh báo
 * "sắp hết dự toán" của cả dự án sẽ sai, nên phải nhìn thấy số đầy đủ.
 */
export function NewProject() {
  const router = useRouter();
  const { pending, error, run } = useAction();
  const [name, setName] = useState("");
  const [budgetText, setBudgetText] = useState("");

  const budget = parseMoneyInput(budgetText);
  const duocBam = name.trim().length > 0 && budget !== null && budget > 0n;

  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="np-name">Tên dự án</Label>
        <Input
          id="np-name"
          value={name}
          placeholder="vd. Nhà Bình Dương"
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div>
        <Label htmlFor="np-budget">Ngân sách dự kiến</Label>
        <Input
          id="np-budget"
          className="num"
          inputMode="numeric"
          value={budgetText}
          placeholder="2,5 tỷ"
          aria-describedby="np-budget-hint"
          onChange={(e) => setBudgetText(e.target.value)}
        />
        {budget !== null && budget > 0n ? (
          <p className="num mt-1.5 text-xs text-muted">{formatVnd(budget)}</p>
        ) : (
          <Hint id="np-budget-hint">Viết sao cũng được: 2,5 tỷ · 2500 tr · 2500000000.</Hint>
        )}
      </div>

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <Button
        variant="primary"
        disabled={pending || !duocBam}
        onClick={() =>
          void run(() => createProjectAction({ name, budget: budgetText }), () => {
            setName("");
            setBudgetText("");
            // Tạo xong là máy chủ đã chuyển cookie sang sổ mới. Về trang chính
            // để người ta thấy ngay cuốn sổ của mình, chứ không ở lại nhìn một
            // cái form vừa trống đi.
            router.push("/");
          })
        }
      >
        {pending ? "Đang tạo…" : "Tạo dự án"}
      </Button>
    </div>
  );
}
