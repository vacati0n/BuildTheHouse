/**
 * Công cụ GHI mẫu — sửa một khoản chi đã có trong sổ.
 *
 * Chọn đúng việc này làm mẫu vì nó bắt phải giải quyết chỗ khó nhất của mọi
 * công cụ ghi: **trỏ đúng khoản nào**. Model không nhìn thấy sổ, nó chỉ nghe
 * "sửa cái đèn hôm nọ thành 3 triệu". Cách xử lý ở đây là:
 *
 * - Tìm được đúng một khoản → dựng đề nghị, DỪNG LẠI, chờ người bấm duyệt.
 * - Tìm ra nhiều khoản → không đoán. Trả danh sách ứng viên kèm mã về cho model
 *   để nó gọi lại với `expenseId`, hoặc hỏi lại gia chủ. Đoán bừa rồi sửa nhầm
 *   khoản là kiểu sai tệ nhất: người dùng không thấy gì bất thường cho tới khi
 *   số tổng lệch.
 * - Không tìm ra khoản nào → nói thẳng, không tạo khoản mới. Ghi mới là việc
 *   của thẻ xác nhận khoản chi, không phải của công cụ này.
 *
 * `run()` KHÔNG bao giờ chạm vào database. Nó chỉ đọc để dựng đề nghị. Mọi
 * đường ghi đều nằm trong `apply()`, và `apply()` chỉ được gọi từ server action
 * sau khi người dùng bấm duyệt.
 */
import { z } from "zod";
import { fold } from "@/lib/text";
import type { FinExpense } from "@/lib/finance/types";
import type { ProposalChange } from "../types";
import { defineTool, deNghi, ketQua, loi, type ToolContext } from "./types";
import { isoDate, ngay, tien } from "./present";

/** Giống `map-draft`: trên một nghìn tỷ cho một khoản lẻ là model đọc nhầm. */
const MAX_AMOUNT = 1_000_000_000_000;

/** Nhiều hơn ngần này ứng viên thì liệt kê cũng vô ích, bảo người dùng nói rõ hơn. */
const MAX_UNGVIEN = 6;

const Input = z.strictObject({
  expenseId: z
    .string()
    .nullable()
    .describe(
      "Mã khoản chi, chỉ dùng khi bạn đã biết từ kết quả trả về trước đó. Lần gọi đầu để null.",
    ),
  find: z
    .string()
    .nullable()
    .describe(
      'Vài từ có trong diễn giải của khoản chi cần sửa, ví dụ "đèn ốp trần". Để null khi đã có expenseId.',
    ),
  newDescription: z.string().optional().describe("Diễn giải mới. Bỏ trường này nếu không đổi."),
  newAmountVnd: z
    .number()
    .nullable()
    .optional()
    .describe(
      "Số tiền mới bằng ĐỒNG, số nguyên. null nghĩa là chuyển về “chưa có giá”. " +
        "Bỏ trường này nếu không đổi tiền.",
    ),
  newStatus: z
    .enum(["PAID", "UNPAID"])
    .optional()
    .describe("PAID = đã trả, UNPAID = còn nợ. Bỏ trường này nếu không đổi."),
  newItemCode: z
    .string()
    .optional()
    .describe("Mã hạng mục mới, lấy đúng từ bảng hạng mục. Bỏ trường này nếu không đổi."),
  newDate: z
    .string()
    .nullable()
    .optional()
    .describe("Ngày chi mới dạng yyyy-mm-dd, null để xoá ngày. Bỏ trường này nếu không đổi."),
  newNote: z
    .string()
    .nullable()
    .optional()
    .describe("Ghi chú mới, null để xoá ghi chú. Bỏ trường này nếu không đổi."),
});

type EditInput = z.infer<typeof Input>;

/** Những trường công cụ này được phép đụng tới. */
interface Fields {
  description: string;
  amount: bigint | null;
  itemId: string;
  status: "PAID" | "UNPAID";
  date: string | null;
  note: string | null;
}

export const editExpenseTool = defineTool<EditInput>({
  name: "sua_khoan_chi",
  kind: "ghi",
  description:
    "Sửa một khoản chi đã có trong sổ: số tiền, diễn giải, hạng mục, trạng thái đã trả/còn nợ, " +
    "ngày, ghi chú. Gọi khi gia chủ nói kiểu “ghi nhầm rồi”, “khoản đèn hôm trước là 3 triệu chứ " +
    "không phải 2 triệu”, “cái đó trả rồi nhé”. KHÔNG dùng để thêm khoản mới. " +
    "Công cụ này không ghi ngay: nó trả về một đề nghị để gia chủ bấm duyệt, nên cứ gọi khi đã " +
    "đủ chắc, đừng xin phép trước trong lời nói.",
  schema: Input,

  async run(input, ctx) {
    // Chốt quyền đặt ngay tại công cụ, không chỉ ở cửa vào trang: một ngày nào
    // đó sẽ có đường gọi mới mà không ai nhớ chặn ở đầu đường.
    if (ctx.role !== "owner") {
      return loi(
        "Người đang hỏi chỉ có quyền xem (link chia sẻ hoặc tài khoản viewer) nên không sửa được sổ. " +
          "Nói lại cho họ biết, đừng thử công cụ ghi nào khác.",
      );
    }

    const s = await ctx.deps.loadSummary();
    const found = timKhoanChi(input, s.idx.snap.expenses);
    if ("error" in found) return loi(found.error);
    if (found.many) return ketQua(lietKe(found.many, ctx));

    const e = found.one;
    const cur = hienTai(e);
    const next = apDung(cur, input, ctx);
    if ("error" in next) return loi(next.error);

    const changes = soSanh(cur, next.fields, ctx);
    if (changes.length === 0) {
      return loi(
        `Khoản "${e.description}" đang đúng như vậy rồi, không có gì để sửa. ` +
          "Hỏi lại gia chủ xem họ muốn đổi gì.",
      );
    }

    return deNghi({
      title: "Sửa khoản chi",
      summary: `Sửa "${e.description}" — ${changes.map((c) => c.label.toLowerCase()).join(", ")}.`,
      changes,
      // Khoá chặt vào đúng khoản vừa tìm được: lúc duyệt không đi tìm lại nữa.
      input: { ...input, expenseId: e.id, find: null } satisfies EditInput,
      check: chupLai(cur, changes),
      warnings: next.warnings,
    });
  },

  async apply(input, ctx, check) {
    if (ctx.role !== "owner") {
      throw new Error("Link chia sẻ chỉ xem — không sửa được dữ liệu.");
    }
    if (input.expenseId === null) {
      throw new Error("Đề nghị thiếu mã khoản chi. Bạn nhờ mình tìm lại giúp.");
    }

    const s = await ctx.deps.loadSummary();
    const e = s.idx.expenseById.get(input.expenseId);
    if (!e) throw new Error("Khoản chi này không còn trong sổ nữa.");

    const cur = hienTai(e);
    // Sổ có đổi trong lúc chờ duyệt thì thà dừng còn hơn ghi đè lên số mới —
    // mục 7, đúng số là ưu tiên số 1.
    const lech = soLaiChup(cur, check, ctx);
    if (lech !== null) {
      throw new Error(
        `Khoản chi vừa thay đổi ở chỗ khác (${lech}) nên mình không ghi đè. Hỏi lại mình một lượt nữa nhé.`,
      );
    }

    const next = apDung(cur, input, ctx);
    if ("error" in next) throw new Error(next.error);
    const f = next.fields;

    await ctx.deps.saveExpense({
      id: e.id,
      itemId: f.itemId,
      vendorId: e.vendorId,
      description: f.description,
      amount: f.amount === null ? null : f.amount.toString(),
      date: f.date,
      status: f.status,
      isDeposit: e.isDeposit,
      isEstimate: e.isEstimate,
      kind: e.kind,
      // Giữ nguyên các liên kết: khoản chi này có thể đang trả cho một mốc hợp
      // đồng hay một dòng kế hoạch mua. Bỏ sót chúng là làm lệch số hợp đồng
      // mà không ai thấy ngay.
      milestoneId: e.milestoneId,
      variationId: e.variationId,
      planLineId: e.planLineId,
      note: f.note,
    });

    return `Đã sửa "${f.description}" trong sổ.`;
  },
});

/** Tìm khoản chi theo mã hoặc theo chữ trong diễn giải. */
function timKhoanChi(
  input: EditInput,
  all: FinExpense[],
): { one: FinExpense; many?: undefined } | { many: FinExpense[]; one?: undefined } | { error: string } {
  if (input.expenseId !== null && input.expenseId.trim() !== "") {
    const hit = all.find((e) => e.id === input.expenseId);
    if (!hit) return { error: "Không còn khoản chi nào mang mã đó. Tìm lại bằng `find` giúp mình." };
    return { one: hit };
  }

  const needle = fold((input.find ?? "").trim());
  if (needle === "") {
    return {
      error: 'Phải cho biết sửa khoản nào: điền `find` vài chữ có trong diễn giải, ví dụ "đèn ốp trần".',
    };
  }

  // Khoản mới ghi gần đây hay là khoản người ta đang nói tới, nên xếp lên trước.
  const hits = all.filter((e) => fold(e.description).includes(needle)).reverse();
  if (hits.length === 0) {
    return {
      error: `Không tìm thấy khoản chi nào có "${input.find}" trong diễn giải. Hỏi lại gia chủ xem ghi là gì.`,
    };
  }
  if (hits.length === 1) return { one: hits[0]! };
  return { many: hits };
}

function lietKe(hits: FinExpense[], ctx: ToolContext): string {
  const head =
    hits.length > MAX_UNGVIEN
      ? `Có ${hits.length} khoản khớp, đây là ${MAX_UNGVIEN} khoản gần nhất`
      : `Có ${hits.length} khoản khớp`;

  const lines = hits.slice(0, MAX_UNGVIEN).map((e) => {
    const label = nhanHangMuc(e.itemId, ctx);
    return `- expenseId=${e.id} | ${label} | "${e.description}" | ${tien(e.amount)} | ${
      e.status === "PAID" ? "đã trả" : "còn nợ"
    } | ngày ${ngay(e.date)}`;
  });

  return [
    `${head}. Chưa sửa gì cả.`,
    ...lines,
    "",
    "Gọi lại sua_khoan_chi với expenseId của đúng khoản cần sửa. Nếu không chắc là khoản nào thì " +
      "đừng đoán — mô tả lại mấy khoản này cho gia chủ chọn.",
  ].join("\n");
}

function hienTai(e: FinExpense): Fields {
  return {
    description: e.description,
    amount: e.amount,
    itemId: e.itemId,
    status: e.status,
    date: isoDate(e.date),
    note: e.note,
  };
}

/**
 * Trộn yêu cầu của model lên giá trị hiện tại.
 * Trường vắng mặt = giữ nguyên. Mọi giá trị lạ đều bị chặn ở đây chứ không được
 * "chữa" cho hợp lệ: thà bắt hỏi lại còn hơn ghi một con số đã bị bóp méo.
 */
function apDung(
  cur: Fields,
  input: EditInput,
  ctx: ToolContext,
): { fields: Fields; warnings: string[] } | { error: string } {
  const warnings: string[] = [];
  const next: Fields = { ...cur };

  if (input.newDescription !== undefined) {
    const d = input.newDescription.trim();
    if (d === "") return { error: "Diễn giải mới để trống thì mình không ghi được." };
    next.description = d;
  }

  if (input.newAmountVnd !== undefined) {
    if (input.newAmountVnd === null) {
      next.amount = null;
    } else {
      const v = input.newAmountVnd;
      if (!Number.isInteger(v) || v <= 0 || v >= MAX_AMOUNT) {
        return {
          error: `Số tiền ${v} không hợp lệ (phải là số nguyên dương, dưới ${MAX_AMOUNT}). Hỏi lại gia chủ cho chắc.`,
        };
      }
      next.amount = BigInt(v);
    }
  }

  if (input.newItemCode !== undefined) {
    const code = input.newItemCode.trim();
    const item =
      ctx.ref.items.find((x) => x.code === code) ??
      ctx.ref.items.find((x) => fold(x.name) === fold(code));
    if (!item) {
      return { error: `Không có hạng mục nào mang mã hay tên "${code}". Chọn lại trong bảng hạng mục.` };
    }
    next.itemId = item.id;
  }

  if (input.newStatus !== undefined) next.status = input.newStatus;

  if (input.newDate !== undefined) {
    if (input.newDate === null) next.date = null;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(input.newDate)) next.date = input.newDate;
    else return { error: `Ngày "${input.newDate}" không đúng dạng yyyy-mm-dd.` };
  }

  if (input.newNote !== undefined) {
    const n = input.newNote === null ? null : input.newNote.trim();
    next.note = n === "" ? null : n;
  }

  // Cùng một luật với sổ chi: chưa có giá thì không thể là "đã trả".
  if (next.amount === null && next.status === "PAID") {
    next.status = "UNPAID";
    warnings.push("Khoản không có giá thì phải là còn nợ — mình để trạng thái chưa trả.");
  }

  return { fields: next, warnings };
}

function soSanh(cur: Fields, next: Fields, ctx: ToolContext): ProposalChange[] {
  const out: ProposalChange[] = [];
  const add = (label: string, before: string, after: string): void => {
    if (before !== after) out.push({ label, before, after });
  };

  add("Diễn giải", cur.description, next.description);
  add("Số tiền", tien(cur.amount), tien(next.amount));
  add("Hạng mục", nhanHangMuc(cur.itemId, ctx), nhanHangMuc(next.itemId, ctx));
  add("Trạng thái", trangThai(cur.status), trangThai(next.status));
  add("Ngày", ngay(cur.date), ngay(next.date));
  add("Ghi chú", cur.note ?? "—", next.note ?? "—");
  return out;
}

/** Chỉ chụp lại đúng những trường đang bị đổi — trường khác đổi thì kệ nó. */
function chupLai(cur: Fields, changes: ProposalChange[]): Record<string, string> {
  const check: Record<string, string> = {};
  for (const c of changes) check[c.label] = c.before;
  return check;
}

/** Trả về nhãn trường đầu tiên lệch so với lúc dựng đề nghị, hoặc null nếu khớp hết. */
function soLaiChup(cur: Fields, check: Record<string, string>, ctx: ToolContext): string | null {
  const now: Record<string, string> = {
    "Diễn giải": cur.description,
    "Số tiền": tien(cur.amount),
    "Hạng mục": nhanHangMuc(cur.itemId, ctx),
    "Trạng thái": trangThai(cur.status),
    Ngày: ngay(cur.date),
    "Ghi chú": cur.note ?? "—",
  };
  for (const [label, before] of Object.entries(check)) {
    if (now[label] !== undefined && now[label] !== before) return label.toLowerCase();
  }
  return null;
}

function trangThai(s: "PAID" | "UNPAID"): string {
  return s === "PAID" ? "đã trả" : "còn nợ";
}

function nhanHangMuc(itemId: string, ctx: ToolContext): string {
  const item = ctx.ref.items.find((i) => i.id === itemId);
  return item ? `${item.code} ${item.name}` : "(hạng mục không còn trong danh sách)";
}
