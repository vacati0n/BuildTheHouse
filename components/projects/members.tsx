"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { removeMemberAction } from "@/lib/actions/projects";

export interface MemberView {
  membershipId: string;
  ten: string;
  email: string | null;
  /** OWNER | EDITOR | VIEWER, nguyên văn trong database. */
  role: string;
  vaoLuc: string;
  daNhan: boolean;
  laToi: boolean;
}

/** Ba vai trò trong schema, hai nghĩa trong app — nói đúng cả hai. */
const VAI_TRO: Record<string, { chu: string; giaiThich: string }> = {
  OWNER: { chu: "Chủ nhà", giaiThich: "sửa được sổ" },
  EDITOR: { chu: "Người ghi", giaiThich: "sửa được sổ" },
  VIEWER: { chu: "Chỉ xem", giaiThich: "không sửa được gì" },
};

/**
 * Ai đang ở trong dự án, và nút gỡ.
 *
 * Gỡ người là việc không hoàn lại được bằng một cú bấm (phải mời lại), nên nút
 * đổi thành "Chắc chưa?" một nhịp trước khi chạy thật — không dùng `confirm()`
 * của trình duyệt, vì hộp ấy không theo hệ thiết kế và trên điện thoại thì nó
 * nhảy ra giữa màn.
 */
export function Members({ members }: { members: MemberView[] }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  const [hoi, setHoi] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <Table caption="Thành viên của dự án đang mở">
        <THead>
          <Th>Người</Th>
          <Th hideBelow="sm">Vai trò</Th>
          <Th num alignLeft hideBelow="sm">
            Vào từ
          </Th>
          <Th />
        </THead>
        <TBody>
          {members.map((m) => {
            const vt = VAI_TRO[m.role] ?? { chu: m.role, giaiThich: "vai trò lạ — không vào được" };
            return (
              <Tr key={m.membershipId}>
                <Td
                  head
                  meta={
                    <span className="sm:hidden">
                      {vt.chu} · {m.vaoLuc}
                    </span>
                  }
                >
                  <span className="flex flex-wrap items-center gap-2">
                    {m.ten}
                    {m.laToi ? <Badge tone="neutral">Bạn</Badge> : null}
                    {m.daNhan ? null : <Badge tone="estimate">Chưa mở sổ lần nào</Badge>}
                  </span>
                  {m.email ? (
                    <span className="mt-0.5 block text-xs text-muted">{m.email}</span>
                  ) : null}
                </Td>
                <Td hideBelow="sm">
                  {vt.chu}
                  <span className="mt-0.5 block text-xs text-muted">{vt.giaiThich}</span>
                </Td>
                <Td num alignLeft hideBelow="sm">
                  {m.vaoLuc}
                </Td>
                <Td className="text-right">
                  {hoi === m.membershipId ? (
                    <span className="inline-flex gap-2">
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={pending}
                        onClick={() =>
                          void run(() => removeMemberAction(m.membershipId), () => {
                            setHoi(null);
                            // Tự rời thì sổ đang mở vừa đổi (hoặc vừa hết).
                            // Ở lại trang này là nhìn danh sách của một dự án
                            // mình không còn ở trong.
                            if (m.laToi) router.push("/");
                          })
                        }
                      >
                        {m.laToi ? "Rời hẳn" : "Gỡ hẳn"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setHoi(null)}>
                        Thôi
                      </Button>
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setHoi(m.membershipId)}
                    >
                      {m.laToi ? "Rời dự án" : "Gỡ"}
                    </Button>
                  )}
                </Td>
              </Tr>
            );
          })}
        </TBody>
      </Table>

      <p className="text-xs text-muted">
        Gỡ xong là mất quyền ngay ở lần tải trang kế tiếp, không phải chờ hết phiên. Chủ nhà cuối
        cùng thì không gỡ được — mời thêm một chủ nhà nữa rồi hãy gỡ.
      </p>
    </div>
  );
}
