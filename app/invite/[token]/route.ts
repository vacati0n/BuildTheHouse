import { NextResponse, type NextRequest } from "next/server";
import { rememberInvite } from "@/lib/invites";

export const dynamic = "force-dynamic";

/**
 * Cửa vào của một link mời: `/invite/<token>`.
 *
 * Đường này CỐ Ý không làm gì cả ngoài việc cất token vào cookie rồi chuyển
 * sang `/moi`. Ba lý do, theo thứ tự quan trọng:
 *
 *  1. **Một GET không được tiêu mất lời mời.** Link này đi qua Zalo, Messenger,
 *     Zalo OA — những chỗ TỰ MỞ link để dựng ảnh xem trước. Nếu cú GET đầu tiên
 *     là cú "nhận lời mời" thì con bot xem trước đã dùng mất cái link dùng một
 *     lần, và người được mời bấm vào chỉ thấy "đã có người dùng rồi". Việc nhận
 *     phải là một cú bấm có chủ ý trên trang `/moi`.
 *  2. **Token không nên nằm lại trên thanh địa chỉ** của trang mà người ta mở
 *     lâu, chụp màn hình, hay gửi cho người khác xem. Sau cú chuyển này, thanh
 *     địa chỉ chỉ còn `/moi`.
 *  3. Chỉ Route Handler và Server Action mới ghi được cookie trong Next.js, nên
 *     dù muốn làm việc này trong một page cũng không được.
 *
 * Không kiểm token ở đây, kể cả kiểm sơ: `/moi` phải kiểm lại từ đầu dù sao đi
 * nữa, và kiểm hai lần ở hai chỗ là hai câu trả lời có cơ hội lệch nhau.
 */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await ctx.params;
  await rememberInvite(token);
  return NextResponse.redirect(new URL("/moi", req.nextUrl.origin));
}
