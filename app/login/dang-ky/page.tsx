import { redirect } from "next/navigation";
import { getSessionState } from "@/lib/auth";
import { moPhienTuToken } from "@/lib/auth-session";
import { IdentityError, dangKy, identityEnabled } from "@/lib/identity";
import { ghiNhanDung, ghiNhanSai, kiemTruocKhiThu } from "@/lib/login-guard";
import { Button } from "@/components/ui/button";
import { Hint, Input, Label } from "@/components/ui/field";

export const metadata = { title: "Đăng ký tài khoản — Quản lý chi phí xây nhà" };

/**
 * Tự đăng ký tài khoản ở XayNha.Identity.Api.
 *
 * Thời Keycloak đây chỉ là một cú chuyển hướng: realm dựng sẵn form đăng ký,
 * chính sách mật khẩu và xác minh email, nên app không tự làm bản thứ hai.
 * Identity không có trang nào cả — nó chỉ có `POST /identity/dang-ky` — nên
 * form phải nằm ở đây. Chính sách mật khẩu vẫn ở phía Identity, và câu từ
 * chối của nó viết sẵn bằng tiếng Việt cho người dùng đọc; trang này chỉ
 * hiện lại nguyên văn chứ không tự đặt luật thứ hai, vì hai bộ luật lệch
 * nhau thì người dùng bị từ chối bởi cái mình không nhìn thấy.
 *
 * Tài khoản ĐẦU TIÊN của hệ thống tự thành chủ nhà. Người thứ hai trở đi
 * đăng ký xong không có vai trò nào và phải chờ chủ nhà cấp — đó là hành vi
 * đúng, và `moPhienTuToken` dọn phiên của họ ngay thay vì để lại một dòng
 * AuthSession mang refresh token sống.
 */

const LOI: Record<string, string> = {
  off: "Chưa cấu hình IDENTITY_URL.",
  "qua-nhieu": "Thử quá nhiều lần trong một phút. Chờ một phút rồi thử lại.",
  "khong-ket-noi":
    "Không gọi được service đăng nhập (XayNha.Identity.Api, cổng 8003). Nó có đang chạy không?",
  khac: "Không tạo được tài khoản.",
};

async function register(formData: FormData): Promise<void> {
  "use server";

  // Cùng bộ đếm với trang đăng nhập, và kiểm TRƯỚC khi gọi Identity. Form
  // đăng ký trả lời "email này đã có tài khoản" nên nó cũng là một công cụ dò
  // xem ai đang dùng app; không đếm ở đây thì khoá bên kia vô nghĩa, kẻ dò chỉ
  // việc đổi sang cửa này.
  const khoa = await kiemTruocKhiThu();
  if (khoa.khoa) redirect(`/login/dang-ky?loi=khoa&phut=${khoa.phutConLai}`);

  const email = String(formData.get("email") ?? "").trim();
  const matKhau = String(formData.get("password") ?? "");

  if (!identityEnabled()) redirect("/login/dang-ky?loi=off");

  let tokens = null;
  let lyDo = "khac";
  let chiTiet: string[] = [];
  try {
    tokens = await dangKy(email, matKhau);
  } catch (err) {
    if (err instanceof IdentityError) {
      lyDo = err.lyDo;
      chiTiet = err.chiTiet;
    }
  }

  if (!tokens) {
    await ghiNhanSai();
    // Câu của Identity ("Mật khẩu phải có ít nhất một chữ hoa") hiện nguyên
    // văn: đây là trang đăng ký, người dùng cần biết phải sửa gì. Trang đăng
    // nhập thì ngược lại — ở đó mọi lý do từ chối phải trông giống hệt nhau.
    const q = new URLSearchParams({ loi: lyDo });
    if (chiTiet.length > 0) q.set("vi", chiTiet.join(" "));
    redirect(`/login/dang-ky?${q.toString()}`);
  }

  await ghiNhanDung();
  const mo = await moPhienTuToken(tokens);
  if (!mo.ok) redirect(`/login?loi=vaitro&ma=${encodeURIComponent(mo.ma)}`);
  redirect("/");
}

export default async function DangKyPage({
  searchParams,
}: {
  searchParams: Promise<{ loi?: string; vi?: string; phut?: string }>;
}) {
  const state = await getSessionState();
  if (state.kind === "no-project") redirect("/chua-co-du-an");
  if (state.kind === "ok" && state.session.role === "owner") redirect("/");

  // Identity tắt thì không có chỗ nào để đăng ký cả — cửa vào lúc đó là
  // `OWNER_PASSWORD`, và nó không có khái niệm "tài khoản mới".
  if (!identityEnabled()) redirect("/login");

  const { loi, vi, phut } = await searchParams;
  const thongBao =
    loi === "khoa"
      ? `Thử nhiều lần quá nên tạm khoá. Thử lại sau ${phut ?? "ít"} phút nữa.`
      : loi
        ? (vi ?? LOI[loi] ?? LOI.khac!)
        : null;

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="card w-full max-w-sm p-8">
        <h1 className="text-lg font-semibold">Đăng ký tài khoản</h1>
        <p className="mt-1 text-sm text-muted">
          Đăng ký xong phải chờ chủ nhà cấp quyền mới vào xem được.
        </p>

        {thongBao ? (
          <p role="alert" className="mt-4 rounded-lg bg-surface-2 px-3 py-2 text-xs text-danger">
            {thongBao}
          </p>
        ) : null}

        <form action={register} className="mt-6">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoFocus
            required
            autoComplete="username"
            className="mb-3"
          />
          <Label htmlFor="password">Mật khẩu</Label>
          <Input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="new-password"
            aria-describedby="mat-khau-goi-y"
          />
          <Hint id="mat-khau-goi-y">
            Ít nhất 12 ký tự, có chữ hoa, chữ thường, chữ số và một ký tự đặc biệt.
          </Hint>
          <Button type="submit" variant="primary" className="mt-4 w-full justify-center">
            Tạo tài khoản
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-muted">
          Đã có tài khoản?{" "}
          <a href="/login" className="font-medium text-ink underline">
            Đăng nhập
          </a>
        </p>
      </div>
    </main>
  );
}
