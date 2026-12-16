/**
 * Hợp đồng chung cho mọi công cụ của trợ lý.
 *
 * Đây là chỗ quan trọng nhất của cả đợt này: số công cụ sẽ còn tăng, nên cái
 * phải chắc là *khuôn* chứ không phải mấy cái đã viết. Thêm một công cụ mới =
 * một file khai báo bằng `defineTool` + một dòng trong `registry.ts`. Không
 * phải sửa vòng lặp, không phải sửa server action, không phải sửa màn hình.
 *
 * Ba điều khuôn này ép:
 *
 * 1. **Xem thì tự do, sửa mới duyệt.** `kind: "doc"` chạy ngay trong vòng lặp;
 *    `kind: "ghi"` KHÔNG được chạm vào database trong `run()` — nó chỉ dựng ra
 *    một đề nghị, vòng lặp dừng lại, người dùng bấm duyệt thì `apply()` mới
 *    chạy. Một công cụ ghi mà viết vào sổ ngay trong `run()` là phá vỡ hợp đồng.
 *
 * 2. **Phân quyền ở từng công cụ.** `run()` và `apply()` của công cụ ghi đều
 *    phải tự kiểm `ctx.role`. Cửa vào trang có thể hở (ai đó mở route mới, ai đó
 *    gọi server action trực tiếp); cái chặn được mọi đường là chốt đặt ngay tại
 *    công cụ. Vòng lặp cũng chặn một lần nữa — hai lớp, cố ý.
 *
 * 3. **Số liệu chỉ đến từ `lib/finance`.** Công cụ nhận `deps.loadSummary()` và
 *    đọc ra, KHÔNG tự cộng trừ. Trợ lý nói một đằng dashboard hiện một nẻo thì
 *    còn tệ hơn là không có trợ lý (mục 7 — "đúng số là ưu tiên số 1").
 */
import { z } from "zod";
import type { RefData } from "@/lib/dto";
import type { Summary } from "@/lib/finance/summary";
import type { ChatProposal } from "../types";

/** Công cụ chỉ đọc hay công cụ đụng vào sổ. */
export type ToolKind = "doc" | "ghi";

export type ChatRole = "owner" | "viewer";

/**
 * Một khoản chi ở dạng sẵn sàng ghi xuống. Số tiền là CHUỖI chữ số đồng, cùng
 * quy ước với `ChatDraft`: bigint không qua được ranh giới server/client.
 */
export interface ExpenseWrite {
  id: string;
  itemId: string;
  vendorId: string | null;
  description: string;
  amount: string | null;
  /** yyyy-mm-dd hoặc null. */
  date: string | null;
  status: "PAID" | "UNPAID";
  isDeposit: boolean;
  isEstimate: boolean;
  kind: "NORMAL" | "LOSS" | "RECOVERY";
  milestoneId: string | null;
  variationId: string | null;
  planLineId: string | null;
  note: string | null;
}

/**
 * Cửa duy nhất để công cụ chạm tới dữ liệu thật.
 *
 * Tiêm vào thay vì import thẳng `prisma` để `lib/chat/tools` chạy được trong
 * unit test không cần DB, không cần mạng — giống hệt lý do `lib/finance` không
 * biết Prisma là gì.
 *
 * Phần lớn công cụ đọc sẽ KHÔNG cần thêm gì vào đây: `Summary` đã chứa sẵn cả
 * snapshot (`summary.idx.snap`), tức là toàn bộ khoản chi, hạng mục, hợp đồng,
 * kế hoạch mua. Chỉ công cụ ghi mới phải thêm một hàm thi hành.
 */
export interface ToolDeps {
  /** Nguồn sự thật duy nhất về tiền. Tính lại mỗi lượt, không cache. */
  loadSummary(): Promise<Summary>;
  /** Ghi đè một khoản chi đã có. Chỉ được gọi từ `apply()`, sau khi người dùng duyệt. */
  saveExpense(row: ExpenseWrite): Promise<void>;
}

export interface ToolContext {
  role: ChatRole;
  ref: RefData;
  /** yyyy-mm-dd — truyền vào để test không phụ thuộc đồng hồ máy. */
  today: string;
  deps: ToolDeps;
}

/**
 * Kết quả một lượt chạy công cụ.
 *
 * `ket-qua` đi tiếp: nội dung quay lại model dưới dạng `tool_result`, vòng lặp
 * chạy tiếp. Dùng cả cho lỗi (`isError`) — model đọc được lỗi thì nó sửa cách
 * gọi hoặc hỏi lại người dùng, hơn hẳn việc ném exception làm chết cả lượt.
 *
 * `de-nghi` dừng lại: vòng lặp thoát, đề nghị hiện lên màn hình chờ duyệt.
 */
export type ToolOutcome =
  | { kind: "ket-qua"; text: string; isError?: boolean }
  | { kind: "de-nghi"; proposal: ProposalDraft };

/** Đề nghị do công cụ dựng; vòng lặp gắn thêm `key` và `tool`. */
export type ProposalDraft = Omit<ChatProposal, "key" | "tool">;

export function ketQua(text: string): ToolOutcome {
  return { kind: "ket-qua", text };
}

/** Lỗi "mềm": model nhận được và tự chữa, không làm hỏng lượt trò chuyện. */
export function loi(text: string): ToolOutcome {
  return { kind: "ket-qua", text, isError: true };
}

export function deNghi(proposal: ProposalDraft): ToolOutcome {
  return { kind: "de-nghi", proposal };
}

/** Phần người viết công cụ phải khai. */
export interface ToolSpec<I> {
  /** Chỉ chữ thường, số và gạch dưới — API không nhận dấu tiếng Việt ở đây. */
  name: string;
  kind: ToolKind;
  /**
   * Mô tả cho model. Nói rõ KHI NÀO gọi, không chỉ nó làm gì: model đời mới
   * khá dè dặt với công cụ, điều kiện kích hoạt viết rõ thì nó gọi đúng hơn.
   */
  description: string;
  /** Vừa sinh ra JSON Schema gửi lên API, vừa kiểm lại thứ model trả về. */
  schema: z.ZodType<I>;
  run(input: I, ctx: ToolContext): Promise<ToolOutcome>;
  /**
   * Chỉ công cụ ghi mới có. Trả về câu báo cho người dùng sau khi thi hành.
   * `check` là ảnh chụp lúc dựng đề nghị — so lại trước khi ghi đè.
   */
  apply?(input: I, ctx: ToolContext, check: Record<string, string>): Promise<string>;
}

/** Công cụ sau khi đã gói — vòng lặp và registry chỉ nhìn thấy dạng này. */
export interface AnyTool {
  name: string;
  kind: ToolKind;
  description: string;
  inputSchema: Record<string, unknown>;
  run(raw: unknown, ctx: ToolContext): Promise<ToolOutcome>;
  apply(raw: unknown, ctx: ToolContext, check: Record<string, string>): Promise<string>;
}

/**
 * Bỏ `$schema` và vài ràng buộc API không nhận, giữ lại phần tả.
 * Zod sinh schema một lần ở thời điểm nạp module nên không tốn gì mỗi lượt.
 */
function toInputSchema(schema: z.ZodType<unknown>): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  delete json["$schema"];
  return json;
}

/**
 * Gói một khai báo thành công cụ chạy được.
 *
 * Chỗ này làm đúng một việc đáng giá: kiểm đầu vào của model bằng Zod TRƯỚC khi
 * `run`/`apply` thấy nó. Người viết công cụ nhận dữ liệu đã đúng kiểu và khỏi
 * phải nhớ tự kiểm — chính chỗ hay quên nhất.
 */
export function defineTool<I>(spec: ToolSpec<I>): AnyTool {
  const inputSchema = toInputSchema(spec.schema as z.ZodType<unknown>);

  return {
    name: spec.name,
    kind: spec.kind,
    description: spec.description,
    inputSchema,

    async run(raw, ctx) {
      const parsed = spec.schema.safeParse(raw);
      if (!parsed.success) {
        return loi(
          `Tham số không hợp lệ: ${parsed.error.issues
            .map((i) => `${i.path.join(".") || "(gốc)"} — ${i.message}`)
            .join("; ")}. Gọi lại cho đúng schema.`,
        );
      }
      return spec.run(parsed.data, ctx);
    },

    async apply(raw, ctx, check) {
      if (!spec.apply) throw new Error(`Công cụ "${spec.name}" không ghi gì cả.`);
      // Kiểm lại lần nữa: đề nghị đi qua trình duyệt rồi mới quay về, nên lúc
      // này nó là dữ liệu từ bên ngoài, không còn là thứ model vừa trả về.
      const parsed = spec.schema.safeParse(raw);
      if (!parsed.success) throw new Error("Đề nghị không còn hợp lệ, bạn hỏi lại giúp mình.");
      return spec.apply(parsed.data, ctx, check);
    },
  };
}
