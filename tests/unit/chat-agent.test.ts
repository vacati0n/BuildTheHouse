import type Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import { computeSummary } from "@/lib/finance/summary";
import type { Snapshot } from "@/lib/finance/types";
import type { ItemRef, RefData } from "@/lib/dto";
import { runAgent, MAX_VONG, type ClaudeMessages } from "@/lib/chat/agent";
import { hoiTroLy } from "@/lib/chat/intent";
import { toolsFor, findTool } from "@/lib/chat/tools/registry";
import { summaryTool } from "@/lib/chat/tools/summary-tool";
import { editExpenseTool } from "@/lib/chat/tools/edit-expense-tool";
import type { ExpenseWrite, ToolContext, ToolDeps } from "@/lib/chat/tools/types";
import { buildSeedSnapshot } from "./helpers/seed-snapshot";

/**
 * Trợ lý đọc sổ và sửa sổ.
 *
 * Hai thứ phải chứng minh được ở đây, và cả hai đều không cần API key:
 *   1. Vòng lặp chạy công cụ ĐỌC ngay, nhưng công cụ GHI thì dừng lại chờ duyệt.
 *      Giả lập SDK bằng một object trả về kịch bản dựng sẵn.
 *   2. Mọi con số trợ lý nói ra đúng bằng số của `lib/finance` — so thẳng với
 *      `computeSummary` chứ không chép lại con số vào bài test.
 */

// ——— Khung giả lập ———

let snap: Snapshot;
let saved: ExpenseWrite[];
let deps: ToolDeps;

function toRef(s: Snapshot): RefData {
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const items: ItemRef[] = s.items.map((i) => ({
    id: i.id,
    code: i.code,
    name: i.name,
    groupCode: groups.get(i.groupId)?.code ?? "",
    groupName: groups.get(i.groupId)?.name ?? "",
  }));
  return { items, vendors: [], rules: [], khoanMo: [] };
}

let ref: RefData;

beforeEach(() => {
  snap = buildSeedSnapshot();
  ref = toRef(snap);
  saved = [];
  deps = {
    loadSummary: async () => computeSummary(snap),
    saveExpense: async (row) => {
      saved.push(row);
    },
  };
});

function ctxFor(role: "owner" | "viewer" = "owner"): ToolContext {
  return { role, ref, today: "2026-12-15", deps };
}

/** Khoản chi duy nhất khớp "Đèn downlight" trong seed. */
function denDownlight() {
  const e = snap.expenses.find((x) => x.description === "Đèn downlight");
  if (!e) throw new Error("Seed đổi rồi — bài test cần khoản 'Đèn downlight'");
  return e;
}

// Dựng `Message` đúng hình dạng SDK trả về. Ép kiểu vì bài test không quan tâm
// tới `usage`, và dựng đủ mọi trường chỉ làm bài test khó đọc.
function tin(
  content: unknown[],
  stop: Anthropic.Message["stop_reason"],
): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  } as unknown as Anthropic.Message;
}

function goiCongCu(name: string, input: unknown, id = "t1"): Anthropic.Message {
  return tin([{ type: "tool_use", id, name, input }], "tool_use");
}

function noi(text: string): Anthropic.Message {
  return tin([{ type: "text", text }], "end_turn");
}

/** SDK giả: trả lần lượt từng tin trong kịch bản, hết thì lặp lại tin cuối. */
function sdkGia(kichBan: Anthropic.Message[]) {
  const sent: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const api: ClaudeMessages = {
    async create(params) {
      sent.push(params);
      return kichBan[Math.min(sent.length - 1, kichBan.length - 1)]!;
    },
  };
  return { api, sent };
}

// ——— Công cụ đọc ———

describe("doc_tong_quan — công cụ đọc", () => {
  it("nói đúng những con số của lib/finance, không tự tính lại", async () => {
    const out = await summaryTool.run({}, ctxFor());
    if (out.kind !== "ket-qua") throw new Error("công cụ đọc phải trả kết quả");

    const s = computeSummary(snap);
    // Số thô phải khớp từng chữ số — đây là chỗ trợ lý dễ lệch khỏi dashboard nhất.
    expect(out.text).toContain(`thô: ${s.spent.toString()}`);
    expect(out.text).toContain(`thô: ${s.debt.toString()}`);
    expect(out.text).toContain(`thô: ${s.budget.toString()}`);
    expect(out.text).toContain(`thô: ${s.forecastNow.toString()}`);
    // Và kèm dạng người đọc được, để model khỏi tự định dạng sai kiểu Việt Nam.
    expect(out.text).toContain("2.243.690.810 ₫");
    expect(out.text).toContain(`${s.pendingPriceCount} khoản`);
  });

  it("nói thẳng là vượt hay còn dư, không bắt model đoán dấu", async () => {
    const out = await summaryTool.run({}, ctxFor());
    if (out.kind !== "ket-qua") throw new Error("công cụ đọc phải trả kết quả");
    const s = computeSummary(snap);
    // Seed hiện tại: dự báo đã vượt ngân sách, cả bây giờ lẫn khi hoàn thiện.
    expect(s.gapNow).toBeLessThan(0n);
    expect(out.text).toMatch(/So với ngân sách ở mức dự báo hiện tại: VƯỢT 241\.297\.140/);
    expect(out.text).toMatch(/So với ngân sách khi hoàn thiện, tầm trung: VƯỢT/);
  });

  it("nói 'còn dư' khi chưa vượt", async () => {
    snap.project.budget = 9_000_000_000n;
    const out = await summaryTool.run({}, ctxFor());
    if (out.kind !== "ket-qua") throw new Error("công cụ đọc phải trả kết quả");
    expect(out.text).toMatch(/So với ngân sách ở mức dự báo hiện tại: còn dư/);
    expect(out.text).not.toMatch(/VƯỢT/);
  });

  it("người xem vẫn đọc được", async () => {
    const out = await summaryTool.run({}, ctxFor("viewer"));
    expect(out.kind).toBe("ket-qua");
  });
});

// ——— Công cụ ghi ———

describe("sua_khoan_chi — công cụ ghi", () => {
  it("chặn người xem ngay tại công cụ, không cần tới vòng lặp", async () => {
    const out = await editExpenseTool.run(
      { expenseId: null, find: "Đèn downlight", newAmountVnd: 3_000_000 },
      ctxFor("viewer"),
    );
    expect(out.kind).toBe("ket-qua");
    if (out.kind !== "ket-qua") return;
    expect(out.isError).toBe(true);
    expect(out.text).toMatch(/chỉ có quyền xem/i);
    expect(saved).toHaveLength(0);
  });

  it("dựng đề nghị mà KHÔNG ghi gì vào sổ", async () => {
    const e = denDownlight();
    const out = await editExpenseTool.run(
      { expenseId: null, find: "đèn downlight", newAmountVnd: 3_000_000 },
      ctxFor(),
    );
    expect(out.kind).toBe("de-nghi");
    if (out.kind !== "de-nghi") return;

    expect(saved).toHaveLength(0);
    expect(out.proposal.changes).toEqual([
      {
        label: "Số tiền",
        before: `3.516.486 ₫ (thô: ${e.amount!.toString()})`,
        after: "3.000.000 ₫ (thô: 3000000)",
      },
    ]);
    // Đề nghị phải khoá vào đúng khoản vừa tìm được, để lúc duyệt khỏi tìm lại.
    expect((out.proposal.input as { expenseId: string }).expenseId).toBe(e.id);
    expect(out.proposal.check["Số tiền"]).toContain(e.amount!.toString());
  });

  it("gặp nhiều khoản khớp thì liệt kê ứng viên chứ không đoán", async () => {
    const out = await editExpenseTool.run(
      { expenseId: null, find: "Đèn spotlight 4000K 12W (5)", newAmountVnd: 1_000_000 },
      ctxFor(),
    );
    expect(out.kind).toBe("ket-qua");
    if (out.kind !== "ket-qua") return;
    expect(out.text).toMatch(/Có 3 khoản khớp/);
    expect(out.text).toMatch(/expenseId=/);
    expect(out.text).toMatch(/Chưa sửa gì cả/);
    expect(saved).toHaveLength(0);
  });

  it("không tìm thấy thì báo lỗi mềm, không tạo khoản mới", async () => {
    const before = snap.expenses.length;
    const out = await editExpenseTool.run(
      { expenseId: null, find: "máy bay trực thăng", newAmountVnd: 1_000_000 },
      ctxFor(),
    );
    expect(out.kind).toBe("ket-qua");
    if (out.kind !== "ket-qua") return;
    expect(out.isError).toBe(true);
    expect(snap.expenses.length).toBe(before);
    expect(saved).toHaveLength(0);
  });

  it.each([
    ["số thực", 3_000_000.5],
    ["số âm", -3_000_000],
    ["số không", 0],
    ["lớn vô lý", 5_000_000_000_000],
  ])("từ chối số tiền %s thay vì ghi bừa", async (_label, newAmountVnd) => {
    const out = await editExpenseTool.run(
      { expenseId: null, find: "Đèn downlight", newAmountVnd },
      ctxFor(),
    );
    expect(out.kind).toBe("ket-qua");
    if (out.kind !== "ket-qua") return;
    expect(out.isError).toBe(true);
    expect(out.text).toMatch(/không hợp lệ/i);
  });

  it("không bịa hạng mục khi model trả mã lạ", async () => {
    const out = await editExpenseTool.run(
      { expenseId: null, find: "Đèn downlight", newItemCode: "99.9" },
      ctxFor(),
    );
    expect(out.kind).toBe("ket-qua");
    if (out.kind !== "ket-qua") return;
    expect(out.isError).toBe(true);
    expect(out.text).toMatch(/hạng mục/i);
  });

  it("xoá giá thì khoản đó thành còn nợ, và nói rõ chuyện đó", async () => {
    const out = await editExpenseTool.run(
      { expenseId: null, find: "Đèn downlight", newAmountVnd: null },
      ctxFor(),
    );
    expect(out.kind).toBe("de-nghi");
    if (out.kind !== "de-nghi") return;
    expect(out.proposal.changes.map((c) => c.label)).toEqual(["Số tiền", "Trạng thái"]);
    expect(out.proposal.warnings.join(" ")).toMatch(/còn nợ/i);
  });

  it("không có gì đổi thì nói thẳng, không dựng đề nghị rỗng", async () => {
    const e = denDownlight();
    const out = await editExpenseTool.run(
      { expenseId: e.id, find: null, newAmountVnd: Number(e.amount) },
      ctxFor(),
    );
    expect(out.kind).toBe("ket-qua");
    if (out.kind !== "ket-qua") return;
    expect(out.isError).toBe(true);
    expect(out.text).toMatch(/không có gì để sửa/i);
  });

  it("kiểm lại tham số bằng schema trước khi công cụ thấy nó", async () => {
    // `find` thiếu hẳn — schema đòi có mặt (dù được phép null).
    const out = await editExpenseTool.run({ expenseId: null }, ctxFor());
    expect(out.kind).toBe("ket-qua");
    if (out.kind !== "ket-qua") return;
    expect(out.isError).toBe(true);
    expect(out.text).toMatch(/Tham số không hợp lệ/);
  });
});

describe("sua_khoan_chi — lúc duyệt", () => {
  it("ghi đúng khoản, giữ nguyên liên kết mốc hợp đồng và kế hoạch mua", async () => {
    const e = snap.expenses.find((x) => x.milestoneId !== null)!;
    const out = await editExpenseTool.run(
      { expenseId: e.id, find: null, newNote: "chốt theo biên bản" },
      ctxFor(),
    );
    if (out.kind !== "de-nghi") throw new Error("phải ra đề nghị");

    const msg = await editExpenseTool.apply(out.proposal.input, ctxFor(), out.proposal.check);
    expect(msg).toMatch(/Đã sửa/);
    expect(saved).toHaveLength(1);
    const row = saved[0]!;
    expect(row.id).toBe(e.id);
    expect(row.note).toBe("chốt theo biên bản");
    // Bỏ sót mấy liên kết này là làm lệch số hợp đồng mà không ai thấy ngay.
    expect(row.milestoneId).toBe(e.milestoneId);
    expect(row.variationId).toBe(e.variationId);
    expect(row.planLineId).toBe(e.planLineId);
    expect(row.amount).toBe(e.amount === null ? null : e.amount.toString());
    expect(row.itemId).toBe(e.itemId);
  });

  it("không ghi đè khi sổ đã đổi trong lúc chờ duyệt", async () => {
    const e = denDownlight();
    const out = await editExpenseTool.run(
      { expenseId: e.id, find: null, newAmountVnd: 3_000_000 },
      ctxFor(),
    );
    if (out.kind !== "de-nghi") throw new Error("phải ra đề nghị");

    // Ai đó sửa khoản này ở màn hình sổ chi trong lúc thẻ đề nghị còn trên màn hình.
    e.amount = 9_999_999n;

    await expect(
      editExpenseTool.apply(out.proposal.input, ctxFor(), out.proposal.check),
    ).rejects.toThrow(/vừa thay đổi ở chỗ khác/);
    expect(saved).toHaveLength(0);
  });

  it("chặn người xem lần nữa ở bước duyệt", async () => {
    const e = denDownlight();
    const out = await editExpenseTool.run(
      { expenseId: e.id, find: null, newAmountVnd: 3_000_000 },
      ctxFor(),
    );
    if (out.kind !== "de-nghi") throw new Error("phải ra đề nghị");

    await expect(
      editExpenseTool.apply(out.proposal.input, ctxFor("viewer"), out.proposal.check),
    ).rejects.toThrow(/chỉ xem/i);
    expect(saved).toHaveLength(0);
  });
});

// ——— Danh bạ công cụ ———

describe("danh bạ công cụ", () => {
  it("người xem không được phát công cụ ghi nào", () => {
    const names = toolsFor("viewer").map((t) => t.name);
    expect(names).toContain("doc_tong_quan");
    expect(names).not.toContain("sua_khoan_chi");
    expect(toolsFor("viewer").every((t) => t.kind === "doc")).toBe(true);
  });

  it("chủ nhà được cả hai", () => {
    expect(toolsFor("owner").map((t) => t.name)).toEqual(["doc_tong_quan", "sua_khoan_chi"]);
  });

  it("mỗi công cụ có JSON Schema dạng object đóng, để model khỏi bịa tham số", () => {
    for (const t of toolsFor("owner")) {
      expect(t.inputSchema["type"]).toBe("object");
      expect(t.inputSchema["additionalProperties"]).toBe(false);
      expect(t.inputSchema["$schema"]).toBeUndefined();
    }
  });

  it("tên công cụ chỉ gồm ký tự API chấp nhận", () => {
    for (const t of toolsFor("owner")) expect(t.name).toMatch(/^[a-z0-9_]{1,64}$/);
  });

  it("tra được công cụ theo tên", () => {
    expect(findTool("doc_tong_quan")?.kind).toBe("doc");
    expect(findTool("sua_khoan_chi")?.kind).toBe("ghi");
    expect(findTool("khong_co")).toBeNull();
  });
});

// ——— Vòng lặp ———

describe("vòng lặp công cụ", () => {
  it("chạy luôn công cụ đọc rồi lặp tiếp để trả lời", async () => {
    const { api, sent } = sdkGia([
      goiCongCu("doc_tong_quan", {}),
      noi("Đã chi 2.243.690.810 ₫, còn lại 256.309.190 ₫."),
    ]);

    const res = await runAgent({
      text: "mình tiêu hết bao nhiêu rồi?",
      history: [],
      ref,
      role: "owner",
      deps,
      today: "2026-12-15",
      messages: api,
    });

    expect(res.reply).toMatch(/2\.243\.690\.810/);
    expect(res.proposals).toBeUndefined();
    expect(sent).toHaveLength(2);

    // Lượt thứ hai phải mang theo kết quả công cụ, đúng tool_use_id.
    const last = sent[1]!.messages.at(-1)!;
    const blocks = last.content as Anthropic.ToolResultBlockParam[];
    expect(last.role).toBe("user");
    expect(blocks[0]!.type).toBe("tool_result");
    expect(blocks[0]!.tool_use_id).toBe("t1");
    expect(String(blocks[0]!.content)).toContain("thô: 2243690810");
  });

  it("KHÔNG chạy công cụ ghi — dừng lại và trả đề nghị cho màn hình", async () => {
    const { api, sent } = sdkGia([
      goiCongCu("sua_khoan_chi", {
        expenseId: null,
        find: "Đèn downlight",
        newAmountVnd: 3_000_000,
      }),
      noi("không bao giờ tới đây"),
    ]);

    const res = await runAgent({
      text: "sửa khoản đèn downlight thành 3 triệu",
      history: [],
      ref,
      role: "owner",
      deps,
      today: "2026-12-15",
      messages: api,
    });

    // Một lượt gọi API duy nhất: thấy công cụ ghi là thoát ngay.
    expect(sent).toHaveLength(1);
    expect(saved).toHaveLength(0);
    expect(res.proposals).toHaveLength(1);
    expect(res.proposals![0]!.tool).toBe("sua_khoan_chi");
    expect(res.proposals![0]!.key).toBe("t1");
    expect(res.proposals![0]!.changes[0]!.label).toBe("Số tiền");
    expect(res.drafts).toEqual([]);
  });

  it("người xem gọi trúng công cụ ghi thì bị chặn ở vòng lặp, không tới công cụ", async () => {
    const { api, sent } = sdkGia([
      goiCongCu("sua_khoan_chi", {
        expenseId: null,
        find: "Đèn downlight",
        newAmountVnd: 3_000_000,
      }),
      noi("Mình chỉ xem được thôi, không sửa sổ giúp bạn được."),
    ]);

    const res = await runAgent({
      text: "sửa khoản đèn thành 3 triệu",
      history: [],
      ref,
      role: "viewer",
      deps,
      messages: api,
    });

    expect(res.proposals).toBeUndefined();
    expect(saved).toHaveLength(0);
    // Công cụ ghi không nằm trong danh sách gửi lên...
    expect((sent[0]!.tools ?? []).map((t) => (t as Anthropic.Tool).name)).toEqual([
      "doc_tong_quan",
    ]);
    // ...mà gọi bừa vẫn bị chặn, và model nhận được lời giải thích.
    const results = sent[1]!.messages.at(-1)!.content as Anthropic.ToolResultBlockParam[];
    expect(results[0]!.is_error).toBe(true);
    expect(String(results[0]!.content)).toMatch(/chỉ có quyền xem/i);
  });

  it("gọi công cụ không có thật thì báo lỗi mềm chứ không chết lượt", async () => {
    const { api } = sdkGia([goiCongCu("xoa_het_so", {}), noi("Xin lỗi, mình không làm được việc đó.")]);
    const res = await runAgent({
      text: "xoá hết sổ đi",
      history: [],
      ref,
      role: "owner",
      deps,
      messages: api,
    });
    expect(res.reply).toMatch(/không làm được/);
  });

  it("chạm trần số vòng thì trả lời tử tế chứ không quay mãi", async () => {
    const { api, sent } = sdkGia([goiCongCu("doc_tong_quan", {})]);

    const res = await runAgent({
      text: "tình hình thế nào",
      history: [],
      ref,
      role: "owner",
      deps,
      messages: api,
    });

    expect(sent).toHaveLength(MAX_VONG);
    expect(res.reply).toMatch(/hỏi cụ thể hơn/i);
    expect(res.source).toBe("none");
    expect(res.proposals).toBeUndefined();
  });

  it("model từ chối thì trả lời bình thường, không đọc content rỗng", async () => {
    const { api } = sdkGia([tin([], "refusal")]);
    const res = await runAgent({
      text: "...",
      history: [],
      ref,
      role: "owner",
      deps,
      messages: api,
    });
    expect(res.reply).toMatch(/không trả lời được/i);
    expect(res.source).toBe("none");
  });

  it("gửi lên đúng model, đúng effort, và vẫn cache danh sách hạng mục", async () => {
    const { api, sent } = sdkGia([noi("chào bạn")]);
    await runAgent({ text: "chào", history: [], ref, role: "owner", deps, messages: api });

    const p = sent[0]!;
    expect(p.model).toBe("claude-opus-5-5");
    expect(p.output_config?.effort).toBe("medium");
    expect(p.thinking).toEqual({ type: "adaptive" });
    const system = p.system as Anthropic.TextBlockParam[];
    expect(system[0]!.cache_control).toEqual({ type: "ephemeral" });
    expect(system[0]!.text).toContain("3.3");
  });

  it("mang theo lịch sử trò chuyện", async () => {
    const { api, sent } = sdkGia([noi("ừ")]);
    await runAgent({
      text: "thế còn công nợ?",
      history: [
        { role: "user", text: "tiêu hết bao nhiêu rồi" },
        { role: "bot", text: "2,24 tỷ" },
      ],
      ref,
      role: "owner",
      deps,
      messages: api,
    });
    expect(sent[0]!.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
  });
});

// ——— Chọn đường ———

describe("chọn đường: ghi sổ hay hỏi trợ lý", () => {
  it.each([
    "mình tiêu hết bao nhiêu rồi?",
    "còn lại bao nhiêu tiền",
    "có vượt ngân sách không",
    "công nợ đang thế nào",
    "sửa khoản đèn hôm qua thành 3 triệu",
    "ghi nhầm rồi, số đó là 2 triệu",
    "xoá giúp mình khoản lavabo",
  ])("đưa câu %s sang trợ lý", (text) => {
    expect(hoiTroLy(text)).toBe(true);
  });

  it.each([
    "đèn ốp trần phòng khách 2.500.000",
    "foam 450k",
    "mua lavabo với vòi, chưa biết giá",
    "hôm qua trả thợ sơn 5 triệu",
  ])("giữ câu %s ở đường ghi sổ", (text) => {
    expect(hoiTroLy(text)).toBe(false);
  });
});
