import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ChatView } from "@/components/chat/chat-view";
import { loadRefData } from "@/lib/dto";
import { hasClaude } from "@/lib/chat/claude-pass";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Trợ lý ghi chi" };
export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  // Người xem vào được, nhưng bộ công cụ gửi lên model không có cái nào ghi
  // (xem lib/chat/tools/registry.ts), nên ở đây không phải chặn cả trang nữa.
  const readOnly = session.role !== "owner";
  const ref = await loadRefData();
  const claude = hasClaude();

  return (
    <>
      <PageHeader
        title="Trợ lý ghi chi"
        subtitle={subtitle(readOnly, claude)}
      />
      <ChatView items={ref.items} claude={claude} readOnly={readOnly} />
    </>
  );
}

function subtitle(readOnly: boolean, claude: boolean): string {
  if (readOnly) {
    return claude
      ? "Hỏi gì về số liệu cũng được. Link chỉ xem nên mình không ghi hay sửa sổ."
      : "Chưa cắm ANTHROPIC_API_KEY nên phần hỏi đáp chưa chạy. Số liệu xem trực tiếp ở các trang bên.";
  }
  return claude
    ? "Kể bạn vừa chi gì, hoặc hỏi “còn bao nhiêu tiền”. Ghi hay sửa thì mình đều hỏi ý bạn trước."
    : "Chưa cắm ANTHROPIC_API_KEY nên mình hiểu kiểu “tên món + số tiền”. Vẫn ghi sổ bình thường.";
}
