/**
 * Công cụ ĐỌC mẫu — "tiêu hết bao nhiêu rồi, còn bao nhiêu, có vượt không".
 *
 * Toàn bộ nội dung của nó là gói lại `loadSummary()`. Không một phép cộng trừ
 * nào ở đây, kể cả phép "còn lại = ngân sách − đã chi" trông vô hại: hễ có hai
 * nơi cùng tính một con số thì sẽ có ngày chúng lệch nhau, và lúc đó trợ lý nói
 * khác dashboard. `Summary` đã có sẵn mọi thứ, việc ở đây chỉ là chọn cái nào
 * đáng nói và viết ra cho dễ đọc.
 */
import { z } from "zod";
import { formatPct } from "@/lib/format";
import { defineTool, ketQua } from "./types";
import { dong, tien } from "./present";

const Input = z.strictObject({});

export const summaryTool = defineTool({
  name: "doc_tong_quan",
  kind: "doc",
  description:
    "Đọc các chỉ số tổng của cả công trình: ngân sách, đã chi, công nợ, số khoản chưa có giá, " +
    "phần còn phải trả theo hợp đồng, dự báo tổng chi, kế hoạch mua còn lại, và chênh lệch so với " +
    "ngân sách. Gọi công cụ này mỗi khi gia chủ hỏi về tình hình tiền nong nói chung — " +
    "“tiêu hết bao nhiêu rồi”, “còn bao nhiêu”, “có vượt ngân sách không”, “dự báo thế nào”. " +
    "Luôn gọi trước khi nói ra bất kỳ con số nào; tuyệt đối không nhớ số từ lượt trước vì sổ có thể vừa đổi.",
  schema: Input,

  async run(_input, ctx) {
    const s = await ctx.deps.loadSummary();

    const lines = [
      dong("Ngân sách", tien(s.budget)),
      dong("Đã chi", tien(s.spent)),
      dong("Công nợ (đã lấy hàng, chưa trả)", tien(s.debt)),
      dong("Số khoản chưa có giá", `${s.pendingPriceCount} khoản`),
      dong("Còn phải trả theo hợp đồng / dự toán", tien(s.committedRemain)),
      dong("Dự báo tổng chi (đã chi + công nợ + cam kết)", tien(s.forecastNow)),
      dong(
        "Kế hoạch mua còn lại (tầm trung / tiết kiệm)",
        `${tien(s.planRemainMid)} / ${tien(s.planRemainSaving)}`,
      ),
      dong(
        "Dự báo khi hoàn thiện (tầm trung / tiết kiệm)",
        `${tien(s.forecastDoneMid)} / ${tien(s.forecastDoneSaving)}`,
      ),
      dong("Còn lại so với ngân sách (ngân sách − đã chi)", tien(s.remainingVsBudget)),
      dong("Tỷ lệ đã chi trên ngân sách", formatPct(s.spentPct, 2)),
      dong("So với ngân sách ở mức dự báo hiện tại", chenh(s.gapNow)),
      dong("So với ngân sách khi hoàn thiện, tầm trung", chenh(s.gapDoneMid)),
      dong("So với ngân sách khi hoàn thiện, tiết kiệm", chenh(s.gapDoneSaving)),
      dong("Thất thoát do hợp đồng vỡ (đã trừ thu hồi)", tien(s.loss)),
    ];

    // Vài nhóm chi nhiều nhất, để trả lời được "tiền đi đâu" mà khỏi cần thêm
    // một công cụ nữa. `breakdown.spent` đã sắp sẵn theo thứ tự giảm dần.
    const top = s.breakdown.spent.slice(0, 5);
    if (top.length > 0) {
      lines.push(
        dong(
          "Năm nhóm đã chi nhiều nhất",
          top.map((p) => `${p.label} ${tien(p.amount)}`).join("; "),
        ),
      );
    }

    lines.push(
      "",
      "Mọi số trên đây lấy thẳng từ lớp tính tiền của app nên đúng bằng số đang hiện ở trang Tổng quan. " +
        "Chép lại dạng đọc được khi trả lời, đừng tự cộng trừ hay làm tròn thêm.",
    );

    return ketQua(lines.join("\n"));
  },
});

/** Gap dương là còn dư, âm là vượt. Nói thẳng chữ "vượt" để model khỏi đoán dấu. */
function chenh(gap: bigint): string {
  if (gap < 0n) return `VƯỢT ${tien(-gap)}`;
  return `còn dư ${tien(gap)}`;
}
