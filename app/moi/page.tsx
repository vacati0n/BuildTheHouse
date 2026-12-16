import Link from "next/link";
import { currentAccount } from "@/lib/auth";
import { findInviteByToken, peekRememberedInvite, INVITE_PROBLEM_TEXT } from "@/lib/invites";
import { AcceptInvite } from "@/components/projects/accept-invite";

export const metadata = { title: "Lời mời vào dự án — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

/**
 * Trang nhận lời mời.
 *
 * Nằm NGOÀI nhóm `(main)` vì người mở nó rất thường chưa thuộc dự án nào, mà
 * layout của `(main)` thì đọc tên dự án đang mở ngay dòng đầu. Trang này cũng
 * không có thanh bên, thanh tab — nó là một cánh cửa, không phải một mục của
 * app.
 *
 * Token không nằm trên URL: nó ở trong cookie `qlxn_moi` mà `/invite/<token>`
 * vừa đặt. Trang chỉ ĐỌC cookie ấy; cú bấm "Nhận lời mời" mới tiêu nó.
 */
export default async function MoiPage() {
  const token = await peekRememberedInvite();
  const invite = token ? await findInviteByToken(token) : null;
  const acc = await currentAccount();

  if (!token || !invite) {
    return (
      <Khung tieuDe="Không có lời mời nào đang chờ">
        <p className="text-sm text-muted">
          {token
            ? INVITE_PROBLEM_TEXT["khong-co"]
            : "Hãy mở lại link mà chủ nhà gửi cho bạn. Link mời chỉ dùng được một lần và có hạn."}
        </p>
        <VeTrang />
      </Khung>
    );
  }

  if (invite.problem) {
    return (
      <Khung tieuDe="Link mời không dùng được">
        <p className="text-sm text-muted">{INVITE_PROBLEM_TEXT[invite.problem]}</p>
        <p className="mt-2 text-sm text-muted">
          Nhắn cho chủ nhà của <b className="font-medium text-ink">{invite.projectName}</b> để xin
          một link khác.
        </p>
        <VeTrang />
      </Khung>
    );
  }

  const vaiTro = invite.role === "VIEWER" ? "chỉ xem" : "chủ nhà (sửa được sổ)";

  // Chưa đăng nhập — hoặc đang xem qua link chia sẻ, cũng là không có tài
  // khoản nào. Lời mời ở lại trong cookie 30 phút, nên đăng nhập xong là nhận
  // được luôn, không phải lục tin nhắn bấm lại link lần nữa.
  if (!acc) {
    return (
      <Khung tieuDe={`Lời mời vào «${invite.projectName}»`}>
        <p className="text-sm text-muted">
          Bạn được mời vào sổ chi của <b className="font-medium text-ink">{invite.projectName}</b>{" "}
          với quyền <b className="font-medium text-ink">{vaiTro}</b>.
        </p>
        <p className="mt-2 text-sm text-muted">
          Đăng nhập (hoặc đăng ký) rồi quay lại đây là xong — lời mời vẫn được giữ.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-[var(--radius-field)] border border-accent bg-accent px-4 text-sm font-medium text-accent-ink md:h-9"
        >
          Đăng nhập để nhận
        </Link>
      </Khung>
    );
  }

  return (
    <Khung tieuDe={`Lời mời vào «${invite.projectName}»`}>
      <p className="text-sm text-muted">
        Bạn đang đăng nhập bằng <b className="font-medium text-ink">{acc.user ?? "tài khoản này"}</b>
        . Nhận lời mời thì tài khoản ấy vào sổ chi của{" "}
        <b className="font-medium text-ink">{invite.projectName}</b> với quyền{" "}
        <b className="font-medium text-ink">{vaiTro}</b>.
      </p>
      <p className="mt-2 text-xs text-muted">
        Link này dùng được đúng một lần. Nhận xong là nó hết hiệu lực.
      </p>
      <AcceptInvite />
    </Khung>
  );
}

function Khung({ tieuDe, children }: { tieuDe: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="card w-full max-w-sm p-6 md:p-8">
        <h1 className="text-lg font-semibold">{tieuDe}</h1>
        <div className="mt-3">{children}</div>
      </div>
    </main>
  );
}

/**
 * Liên kết trông như nút phụ.
 *
 * Cố ý KHÔNG bọc `<Button>` trong `<Link>`: một `<button>` nằm trong một `<a>`
 * là HTML không hợp lệ, và trình đọc màn hình đọc ra hai phần tử bấm được
 * lồng nhau. Trang này nằm trong bộ 16 bài e2e quét axe, nên nó phải sạch.
 */
function VeTrang() {
  return (
    <Link
      href="/"
      className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-[var(--radius-field)] border border-border bg-surface px-4 text-sm font-medium text-ink hover:border-rule hover:bg-surface-2 md:h-9"
    >
      Về trang chính
    </Link>
  );
}
