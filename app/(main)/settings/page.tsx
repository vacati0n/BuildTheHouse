import { prisma, withProject } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { formatDateTime, formatVnd } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { ProjectSettings } from "@/components/settings/project-settings";
import { ShareLinks, type ShareLinkData } from "@/components/settings/share-links";
import { DataTools } from "@/components/settings/data-tools";

export const metadata = { title: "Cài đặt — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getSession();
  if (session?.role !== "owner") {
    // Người xem qua link chia sẻ: nói rõ lý do thay vì ném lỗi 500.
    return (
      <>
        <PageHeader title="Cài đặt" />
        <Card>
          <CardBody>
            <h2 className="text-base font-semibold">Chỉ chủ nhà mở được trang này</h2>
            <p className="mt-1 text-sm text-muted">
              Link chia sẻ chỉ để xem số liệu. Cài đặt dự án, link chia sẻ và bản sao lưu nằm ở
              tài khoản của chủ nhà.
            </p>
          </CardBody>
        </Card>
      </>
    );
  }

  const [project, links, counts] = await withProject(session.projectId, () =>
    Promise.all([
      prisma.project.findFirst(),
      prisma.shareLink.findMany({ orderBy: { createdAt: "desc" } }),
      Promise.all([
        prisma.expense.count({ where: { deletedAt: null } }),
        prisma.item.count(),
        prisma.planLine.count(),
        prisma.auditLog.count(),
      ]),
    ]),
  );
  if (!project) throw new Error("Chưa có dự án. Chạy `npm run db:seed` trước.");

  const [expenses, items, planLines, audits] = counts;

  const shareData: ShareLinkData[] = links.map((l) => ({
    id: l.id,
    token: l.token,
    label: l.label,
    createdAt: formatDateTime(l.createdAt),
    revoked: l.revokedAt !== null,
    lastSeen: l.lastSeen ? formatDateTime(l.lastSeen) : null,
  }));

  return (
    <>
      <PageHeader title="Cài đặt" subtitle="Thông tin dự án, link chia sẻ và dữ liệu." />

      <div className="space-y-6">
        <Card>
          <CardBody>
            <h2 className="text-base font-semibold">Dự án</h2>
            <p className="mt-1 text-sm text-muted">
              Đang theo dõi <span className="num">{expenses}</span> khoản chi trong{" "}
              <span className="num">{items}</span> hạng mục, <span className="num">{planLines}</span>{" "}
              dòng kế hoạch mua. Ngân sách hiện tại{" "}
              <span className="num">{formatVnd(project.budget)}</span>.
            </p>
            <div className="mt-4">
              <ProjectSettings
                data={{
                  name: project.name,
                  budget: Number(project.budget),
                  contingencyPct: project.contingencyPct,
                  nearLimitPct: project.nearLimitPct,
                }}
              />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h2 className="text-base font-semibold">Link chia sẻ chỉ xem</h2>
            <p className="mt-1 text-sm text-muted">
              Ai có link sẽ xem được toàn bộ số liệu nhưng không sửa được gì. Thu hồi thì link
              mất tác dụng ngay lập tức.
            </p>
            <div className="mt-4">
              <ShareLinks links={shareData} />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h2 className="text-base font-semibold">Sao lưu &amp; khôi phục</h2>
            <p className="mt-1 text-sm text-muted">
              Bản sao lưu gồm toàn bộ dữ liệu, kể cả{" "}
              <span className="num">{audits}</span> dòng lịch sử thay đổi. Chạy{" "}
              <code className="rounded bg-surface-2 px-1 py-0.5 text-xs">npm run backup</code> để
              sao lưu hằng ngày ra thư mục <code className="text-xs">backups/</code>.
            </p>
            <div className="mt-4">
              <DataTools />
            </div>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
