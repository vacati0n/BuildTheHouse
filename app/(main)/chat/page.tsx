import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ChatView } from "@/components/chat/chat-view";
import { Card, CardBody } from "@/components/ui/card";
import { loadRefData } from "@/lib/dto";
import { hasClaude } from "@/lib/chat/claude-pass";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Trợ lý ghi chi" };
export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const session = await getSession();

  // Người xem qua link chia sẻ không ghi được gì, nên nói thẳng thay vì để họ
  // gõ một lúc rồi mới báo lỗi.
  if (session?.role !== "owner") {
    return (
      <>
        <PageHeader title="Trợ lý ghi chi" />
        <Card>
          <CardBody>
            <p className="text-sm text-muted">
              Chỉ chủ nhà dùng được trợ lý, vì nó ghi khoản chi vào sổ. Link chia sẻ chỉ xem
              được số liệu.
            </p>
          </CardBody>
        </Card>
      </>
    );
  }

  const ref = await loadRefData();
  const claude = hasClaude();

  return (
    <>
      <PageHeader
        title="Trợ lý ghi chi"
        subtitle={
          claude
            ? "Kể bạn vừa chi gì, mình đọc rồi hiện thẻ xác nhận. Bấm Lưu thì mới vào sổ."
            : "Chưa cắm ANTHROPIC_API_KEY nên mình hiểu kiểu “tên món + số tiền”. Vẫn ghi sổ bình thường."
        }
      />
      <ChatView items={ref.items} claude={claude} />
    </>
  );
}
