import { redirect } from "next/navigation";
import { checkOwnerPassword, getSession, startSession } from "@/lib/auth";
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

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await getSession()) redirect("/");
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
      </div>
    </main>
  );
}
