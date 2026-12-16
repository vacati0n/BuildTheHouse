import { prisma, withProject } from "@/lib/db";
import { getSessionState } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/nav/sidebar";
import { TabBar } from "@/components/nav/tabbar";
import { TopBar } from "@/components/nav/topbar";
import { ReadOnlyProvider } from "@/components/read-only";
import { QuickAddFab } from "@/components/expenses/quick-add-fab";
import { backendUrl } from "@/lib/backend";

/**
 * Mục 7: không cache số tổng — mọi trang tính lại từ DB ở mỗi request,
 * nên con số trên màn hình luôn là số đúng tại thời điểm xem.
 */
export const dynamic = "force-dynamic";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const state = await getSessionState();
  if (state.kind === "none") redirect("/login");
  // Đăng nhập rồi, nhưng chưa ai mời vào dự án nào. KHÔNG đẩy về `/login`:
  // họ vừa đăng nhập đúng xong, đăng nhập lại cũng ra đúng chỗ này, và màn
  // hình đăng nhập không nói được họ đang thiếu cái gì. Xem `/chua-co-du-an`.
  if (state.kind === "no-project") redirect("/chua-co-du-an");
  const session = state.session;

  // Ngữ cảnh mở tại đây chỉ bao đúng lời gọi này. Phần render của `children`
  // chạy trong ngữ cảnh async khác nên KHÔNG thừa hưởng — mỗi trang tự mở lấy
  // qua `loadSnapshot()`. Xem ghi chú ở lib/data.ts.
  const project = await withProject(session.projectId, () =>
    prisma.project.findFirst({ select: { name: true } }),
  );
  const name = project?.name ?? "Dự án";
  const readOnly = session.role !== "owner";
  // Người xem có thể đến từ hai đường khác hẳn nhau: link chia sẻ ẩn danh,
  // hoặc tài khoản Keycloak chỉ có vai trò viewer. Nói nhầm đường là người
  // dùng đi tìm cách "thoát link chia sẻ" không tồn tại.
  const viaShareLink = readOnly && !session.sid;

  return (
    <ReadOnlyProvider value={readOnly}>
      <div className="flex min-h-dvh">
        <Sidebar projectName={name} showBackend={backendUrl() !== null} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar projectName={name} readOnly={readOnly} />
          {readOnly ? (
            <p className="no-print border-b border-border bg-surface-2 px-4 py-1.5 text-center text-xs text-muted max-md:hidden">
              {viaShareLink
                ? "Bạn đang xem qua link chia sẻ — chỉ xem, không sửa được dữ liệu."
                : `Tài khoản ${session.user ?? "này"} chỉ có quyền xem — không sửa được dữ liệu.`}
            </p>
          ) : null}
          {/* Đáy trang chừa đúng chiều cao thanh tab (đã cộng vạch home) rồi
              mới tới khoảng thở — dòng cuối của sổ chi không bị thanh tab
              liếm mất. Xem --tabbar-h trong globals.css. */}
          <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-5 pb-[calc(var(--tabbar-h)+1.5rem)] md:px-6 md:pt-6 md:pb-10 lg:px-8">
            {children}
          </main>
        </div>
        <TabBar />
        {readOnly ? null : <QuickAddFab />}
      </div>
    </ReadOnlyProvider>
  );
}
