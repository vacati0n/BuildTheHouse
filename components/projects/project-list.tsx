"use client";

import { useRouter } from "next/navigation";
import { useAction } from "@/components/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Icon } from "@/components/ui/icon";
import { switchProjectAction } from "@/lib/actions/projects";

export interface ProjectRow {
  id: string;
  name: string;
  /** Vai trò của chính người đang xem, đã rút về hai mức của app. */
  role: "owner" | "viewer";
  dangMo: boolean;
}

/**
 * Danh sách dự án mình là thành viên, và cú chuyển sổ.
 *
 * Không làm menu đổ xuống ở thanh bên: cả hệ này dựng thứ bậc bằng nét kẻ và
 * khoảng trắng, và một danh sách phẳng thì đọc được ở 375px mà không cần một
 * lớp nổi nào. Dự án đang mở đánh dấu bằng CHỮ ("Đang mở") chứ không chỉ bằng
 * màu — luật thứ ba của DESIGN.md.
 */
export function ProjectList({
  projects,
  /** Phiên này đến từ link chia sẻ: không có tài khoản, nên không có danh sách. */
  quaLinkChiaSe,
  /** Có khối "Mở một cuốn sổ mới" ở ngay dưới không. */
  coKhoiTaoMoi,
}: {
  projects: ProjectRow[];
  quaLinkChiaSe?: boolean;
  coKhoiTaoMoi?: boolean;
}) {
  const router = useRouter();
  const { pending, error, run } = useAction();

  if (projects.length === 0) {
    // Ba câu khác nhau cho ba hoàn cảnh khác nhau. Một câu chung sẽ bảo người
    // xem qua link chia sẻ đi tìm một khối "tạo dự án" không tồn tại trên màn
    // hình của họ — chỉ dẫn sai còn tệ hơn không chỉ dẫn.
    if (quaLinkChiaSe) {
      return (
        <Empty
          title="Bạn đang xem qua link chia sẻ"
          hint="Link chia sẻ mở đúng một cuốn sổ và chỉ cho xem. Muốn có danh sách dự án của riêng mình thì phải đăng nhập bằng tài khoản."
        />
      );
    }
    return (
      <Empty
        title="Chưa thuộc dự án nào"
        hint={
          coKhoiTaoMoi
            ? "Xin chủ nhà một link mời, hoặc tự mở một cuốn sổ mới ở khối ngay bên dưới."
            : "Xin chủ nhà một link mời. Tài khoản chỉ-xem không tự tạo dự án được."
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <ul className="divide-y divide-border border-y border-border">
        {projects.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {p.name}
                {p.dangMo ? <Badge tone="accent">Đang mở</Badge> : null}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {p.role === "owner" ? "Bạn là chủ nhà — sửa được sổ" : "Bạn chỉ xem được"}
              </p>
            </div>
            {p.dangMo ? (
              <span className="inline-flex h-11 items-center gap-1.5 px-1 text-xs text-muted md:h-9">
                <Icon name="check" size={16} className="text-accent" />
                Sổ đang mở
              </span>
            ) : (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  void run(() => switchProjectAction(p.id), () => router.push("/"))
                }
              >
                Mở sổ này
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
