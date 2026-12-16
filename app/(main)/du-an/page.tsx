import { getSessionState } from "@/lib/auth";
import { prisma, withProject } from "@/lib/db";
import { listMembers, listProjectsOf } from "@/lib/projects";
import { formatDate, formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { ProjectList, type ProjectRow } from "@/components/projects/project-list";
import { NewProject } from "@/components/projects/new-project";
import { Members, type MemberView } from "@/components/projects/members";
import { Invites, type InviteView } from "@/components/projects/invites";

export const metadata = { title: "Dự án & thành viên — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

/**
 * Một trang cho cả bốn việc: chọn sổ, mở sổ mới, mời người, xem ai đang trong sổ.
 *
 * Vì sao một trang chứ không phải một menu đổ xuống ở thanh bên: cả bốn việc
 * này đều hiếm (chuyển dự án vài lần một tháng, mời người vài lần một đời dự
 * án), và việc hiếm thì cần ĐỌC ĐƯỢC hơn là cần nhanh. Một danh sách phẳng
 * đọc được ở 375px bằng đúng một cú cuộn, không cần một lớp nổi nào, không có
 * bẫy "bấm ra ngoài là mất".
 *
 * Người chỉ-xem vẫn mở được trang này, nhưng chỉ thấy khối đầu: họ cần biết
 * mình đang ở sổ nào và chuyển được sang sổ khác mình được mời. Mời người và
 * gỡ người thì không.
 */
export default async function DuAnPage() {
  const state = await getSessionState();
  // Layout của (main) đã chặn hai trường hợp kia rồi; nhánh này để TypeScript
  // yên tâm, và để trang không vỡ nếu có ngày ai đó render nó ở chỗ khác.
  if (state.kind !== "ok") return null;

  const { session, accountId } = state;
  const laChuNha = session.role === "owner";

  // Người xem qua link chia sẻ không có tài khoản, nên không có danh sách dự
  // án nào để liệt kê — chính cái token là giấy phép, và nó mở đúng một cửa.
  const duAn = accountId ? await listProjectsOf(accountId) : [];
  const rows: ProjectRow[] = duAn.map((p) => ({
    id: p.id,
    name: p.name,
    role: p.role,
    dangMo: p.id === session.projectId,
  }));

  const members: MemberView[] = laChuNha
    ? (await listMembers(session.projectId, accountId)).map((m) => ({
        membershipId: m.membershipId,
        ten: m.ten,
        email: m.email,
        role: m.role,
        vaoLuc: formatDate(m.invitedAt),
        daNhan: m.acceptedAt !== null,
        laToi: m.laToi,
      }))
    : [];

  // `prisma.invite` tự lọc theo dự án đang mở — không có tham số `projectId`
  // nào ở đây, nên cũng không có gì để quên.
  const inviteRows = laChuNha
    ? await withProject(session.projectId, () =>
        prisma.invite.findMany({
          select: {
            id: true,
            label: true,
            role: true,
            createdAt: true,
            expiresAt: true,
            revokedAt: true,
            usedAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
      )
    : [];

  const bayGio = Date.now();
  const invites: InviteView[] = inviteRows.map((iv) => ({
    id: iv.id,
    label: iv.label,
    role: iv.role,
    taoLuc: formatDateTime(iv.createdAt),
    hanDen: formatDateTime(iv.expiresAt),
    trangThai: iv.revokedAt
      ? "da-thu-hoi"
      : iv.usedAt
        ? "da-dung"
        : iv.expiresAt.getTime() <= bayGio
          ? "het-han"
          : null,
  }));

  return (
    <>
      <PageHeader
        title="Dự án & thành viên"
        subtitle="Chọn sổ để mở, mở sổ mới, và quyết ai được vào sổ này."
      />

      <div className="space-y-6">
        <Card>
          <CardBody>
            <h2 className="text-base font-semibold">Sổ của bạn</h2>
            <p className="mt-1 text-sm text-muted">
              Mỗi dự án là một ngôi nhà, một cuốn sổ riêng. Số của nhà này không bao giờ lẫn vào
              nhà kia.
            </p>
            <div className="mt-4">
              <ProjectList
                projects={rows}
                quaLinkChiaSe={accountId === null}
                coKhoiTaoMoi={laChuNha}
              />
            </div>
          </CardBody>
        </Card>

        {laChuNha ? (
          <Card>
            <CardBody>
              <h2 className="text-base font-semibold">Mở một cuốn sổ mới</h2>
              <p className="mt-1 text-sm text-muted">
                Xây thêm nhà, hay ghi hộ sổ cho bố mẹ. Bạn thành chủ nhà của sổ mới, và app chuyển
                sang đó luôn.
              </p>
              <div className="mt-4">
                <NewProject />
              </div>
            </CardBody>
          </Card>
        ) : null}

        {laChuNha ? (
          <>
            <Card>
              <CardBody>
                <h2 className="text-base font-semibold">Thành viên của sổ đang mở</h2>
                <p className="mt-1 text-sm text-muted">
                  Những người này mở được sổ <b className="font-medium text-ink">hiện tại</b>. Họ
                  không thấy gì của các dự án khác.
                </p>
                <div className="mt-4">
                  <Members members={members} />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <h2 className="text-base font-semibold">Mời người vào sổ này</h2>
                <p className="mt-1 text-sm text-muted">
                  Tạo một link rồi gửi qua Zalo. Người kia mở link, đăng nhập, là thành thành viên.
                  Mỗi link dùng được <b className="font-medium text-ink">một lần</b>, có hạn, và
                  thu hồi được bất cứ lúc nào.
                </p>
                <div className="mt-4">
                  <Invites invites={invites} />
                </div>
              </CardBody>
            </Card>
          </>
        ) : (
          <Card>
            <CardBody>
              <h2 className="text-base font-semibold">Mời người và gỡ người</h2>
              <p className="mt-1 text-sm text-muted">
                Chỉ chủ nhà làm được. Tài khoản của bạn đang ở quyền chỉ xem trên sổ này.
              </p>
            </CardBody>
          </Card>
        )}
      </div>
    </>
  );
}
