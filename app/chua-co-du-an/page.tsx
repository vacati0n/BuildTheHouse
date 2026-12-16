import { redirect } from "next/navigation";
import { getSessionState } from "@/lib/auth";
import { NewProject } from "@/components/projects/new-project";
import { LogoutButton } from "@/components/nav/logout-button";

export const metadata = { title: "Chưa có dự án — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

/**
 * Câu trả lời cho một câu hỏi rất cụ thể: *tài khoản mới đăng nhập, chưa ai
 * mời, hệ thống có 3 dự án — họ thấy gì?*
 *
 * Trước đợt này họ thấy trang đăng nhập. Đường đi là thế này: `resolveProject`
 * không ra dự án nào → `getSession()` trả `null` → layout `(main)` đẩy về
 * `/login` → `/login` thấy chưa phải chủ nhà nên vẽ lại ô mật khẩu. Người dùng
 * vừa đăng nhập đúng xong lại thấy form đăng nhập, không một dòng chữ nào nói
 * vì sao. Họ sẽ đăng nhập lại, và lại thấy đúng thế.
 *
 * Luật cấp-dự-án-đầu-tiên trong `lib/auth.ts` chỉ chạy khi database có ĐÚNG
 * MỘT dự án. Nó đúng, và không nên sửa. Nhưng cái giây phút app tạo được dự án
 * thứ hai — tức là ngay trong đợt này — thì luật ấy tắt, và màn hình câm kia
 * trở thành đường đi mặc định của mọi tài khoản mới. Trang này là chỗ đường ấy
 * dẫn tới thay thế.
 *
 * Nó nói ba điều, đúng thứ tự người ta cần: *bạn đang là ai*, *bạn đang thiếu
 * cái gì* (một lời mời), và *bạn làm gì được ngay bây giờ* (tự mở sổ mới, nếu
 * tài khoản có quyền sửa).
 *
 * Nằm ngoài nhóm `(main)`: layout của `(main)` lại đẩy về đây, thành vòng lặp.
 */
export default async function ChuaCoDuAnPage() {
  const state = await getSessionState();
  if (state.kind === "none") redirect("/login");
  // Đã có dự án rồi mà lạc vào đây thì đưa về sổ, đừng bắt đọc.
  if (state.kind === "ok") redirect("/");

  const coTheTao = state.role === "owner";

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="card p-6 md:p-8">
          <h1 className="text-xl font-semibold">Tài khoản chưa thuộc dự án nào</h1>
          <p className="mt-2 text-sm text-muted">
            Bạn đã đăng nhập{state.user ? ` bằng ${state.user}` : ""} — không có gì hỏng cả. Chỉ là
            chưa có chủ nhà nào mời bạn vào sổ chi của họ, nên chưa có số nào để xem.
          </p>

          <div className="mt-5 border-t border-border pt-5">
            <h2 className="label-tech">Cách vào sổ của người khác</h2>
            <p className="mt-1.5 text-sm text-muted">
              Nhắn cho chủ nhà, xin một <b className="font-medium text-ink">link mời</b>. Họ vào
              trang «Dự án &amp; thành viên» của họ, bấm tạo link, rồi gửi qua Zalo. Bạn mở link ấy
              là vào được ngay — lúc đó đã đăng nhập rồi nên chỉ còn một cú bấm.
            </p>
          </div>

          <div className="mt-5 border-t border-border pt-5">
            <h2 className="label-tech">Hoặc tự mở một cuốn sổ mới</h2>
            {coTheTao ? (
              <>
                <p className="mt-1.5 mb-4 text-sm text-muted">
                  Nhà của bạn thì bạn là chủ. Nhập tên và ngân sách dự kiến — sửa lại lúc nào cũng
                  được.
                </p>
                <NewProject />
              </>
            ) : (
              <p className="mt-1.5 text-sm text-muted">
                Tài khoản này chỉ có quyền xem, nên không tạo được dự án mới. Bạn cần một link mời
                từ chủ nhà.
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 flex justify-center">
          <LogoutButton label="Đăng xuất" />
        </div>
      </div>
    </main>
  );
}
