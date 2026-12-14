import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { startSession } from "@/lib/auth";

/**
 * Mở link chia sẻ: xác thực token rồi chuyển sang phiên "chỉ xem".
 */
export default async function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const link = await prisma.shareLink.findUnique({ where: { token } });

  if (!link || link.revokedAt) {
    return (
      <main className="grid min-h-dvh place-items-center px-4">
        <div className="card max-w-sm p-8 text-center">
          <h1 className="text-lg font-semibold">Link không còn hiệu lực</h1>
          <p className="mt-2 text-sm text-muted">
            Link chia sẻ này đã bị thu hồi hoặc không tồn tại. Hãy xin chủ nhà link mới.
          </p>
        </div>
      </main>
    );
  }

  await prisma.shareLink.update({ where: { id: link.id }, data: { lastSeen: new Date() } });
  await startSession({ role: "viewer", token });
  redirect("/");
}
