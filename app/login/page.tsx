import { redirect } from "next/navigation";
import { checkOwnerPassword, endSession, getSession, startSession } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";

export const metadata = { title: "Đăng nhập — Quản lý chi phí xây nhà" };

async function login(formData: FormData): Promise<void> {
  "use server";
  const password = String(formData.get("password") ?? "");
  if (!checkOwnerPassword(password)) redirect("/login?error=1");
  await startSession({ role: "owner" });
  redirect("/");
}

async function logout(): Promise<void> {
  "use server";
  await endSession();
  redirect("/login");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  // Người đang xem qua link chia sẻ vẫn phải vào được đây để đăng nhập làm chủ
  // nhà, nên chỉ chuyển hướng khi đã là chủ nhà.
  const session = await getSession();
  if (session?.role === "owner") redirect("/");
  const { error } = await searchParams;

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="card w-full max-w-sm p-8">
        <div
          aria-hidden="true"
          className="mb-5 grid h-10 w-10 place-items-center rounded-xl bg-accent text-base font-semibold text-accent-ink"
        >
          N
        </div>
        <h1 className="text-lg font-semibold">Quản lý chi phí xây nhà</h1>
        <p className="mt-1 text-sm text-muted">
          Dữ liệu tài chính riêng tư — nhập mật khẩu để tiếp tục.
        </p>

        <form action={login} className="mt-6">
          <Label htmlFor="password">Mật khẩu</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoFocus
            autoComplete="current-password"
            aria-describedby={error ? "login-error" : undefined}
          />
          {error ? (
            <p id="login-error" role="alert" className="mt-2 text-xs text-danger">
              Mật khẩu không đúng.
            </p>
          ) : null}
          <Button type="submit" variant="primary" className="mt-4 w-full justify-center">
            Đăng nhập
          </Button>
        </form>

        {session ? (
          <form action={logout} className="mt-4 border-t border-border pt-4">
            <p className="text-xs text-muted">
              Bạn đang xem qua link chia sẻ. Đăng nhập ở trên để sửa dữ liệu, hoặc thoát hẳn.
            </p>
            <Button type="submit" variant="ghost" className="mt-2 px-0">
              Thoát link chia sẻ
            </Button>
          </form>
        ) : null}
      </div>
    </main>
  );
}
