import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { dungSchema, xoaSchema } from "../pg-schema";
import { backupToJson, exportBackup, restoreBackup } from "@/lib/backup-core";
import {
  currentProjectId,
  MissingProjectContextError,
  projectDbFrom,
  SCOPED_MODELS,
  scopeToProject,
  withProject,
  WrongProjectWriteError,
} from "@/lib/project-scope";

/**
 * Bộ kiểm chứng cô lập: gia chủ A không được chạm tới bất cứ thứ gì của gia chủ B.
 *
 * Chạy trên Postgres thật, không giả lập: dựng một schema riêng, nạp hai dự án
 * với dữ liệu đầy đủ của cả hai, rồi hỏi từng câu một.
 *
 * Bài quan trọng nhất là bài cuối: gọi Prisma mà QUÊN ngữ cảnh dự án thì phải
 * NÉM LỖI, không được trả dữ liệu của ai cả.
 */

/** Schema riêng của file test này. Không file test nào khác được trùng tên. */
const SCHEMA = "test_iso";

/** Client dùng chung của lib/db — một bài dưới có nạp, nên phải ngắt luôn. */
let appDb: { $disconnect: () => Promise<void> } | undefined;
let root: PrismaClient;
/** Client của gia chủ A và gia chủ B — đã chốt sẵn vào dự án của mình. */
let A: PrismaClient;
let B: PrismaClient;
/** Client đọc ngữ cảnh từ AsyncLocalStorage — đúng như `prisma` của lib/db.ts. */
let ambient: PrismaClient;

interface Built {
  projectId: string;
  groupId: string;
  itemId: string;
  vendorId: string;
  contractId: string;
  milestoneId: string;
  variationId: string;
  expenseId: string;
  allocationId: string;
  attachmentId: string;
  planLineId: string;
  auditLogId: string;
  keywordRuleId: string;
  shareLinkId: string;
  inviteId: string;
}

/**
 * Dựng một bộ dữ liệu đầy đủ 13 bảng cho một dự án, qua đúng lớp bọc.
 *
 * Không chỗ nào truyền `projectId` bằng tay: nếu lớp bọc không điền thì khoá
 * ngoại tới `Project` sẽ từ chối chuỗi rỗng và bài kiểm đỏ ngay ở đây.
 */
async function build(db: PrismaClient, projectId: string, tag: string): Promise<Built> {
  const group = await db.categoryGroup.create({
    data: { code: "1", name: `Nhóm 1 của ${tag}`, sortOrder: 0, budget: 1_000_000_000n },
  });
  const item = await db.item.create({
    data: { groupId: group.id, code: "MONG", name: `Móng nhà ${tag}`, budget: 200_000_000n },
  });
  // Cả hai gia chủ cùng có nhà cung cấp tên "Anh Tuấn" — chuyện schema cũ
  // không cho phép, và là lý do 4 ràng buộc @unique phải mọc thêm một chiều.
  const vendor = await db.vendor.create({ data: { name: "Anh Tuấn", type: "CONTRACTOR" } });
  const contract = await db.contract.create({
    data: { vendorId: vendor.id, itemId: item.id, title: `HĐ của ${tag}`, baseValue: 500_000_000n },
  });
  const milestone = await db.milestone.create({
    data: { contractId: contract.id, itemId: item.id, name: "Đợt 1", plannedAmount: 100_000_000n },
  });
  const variation = await db.variation.create({
    data: {
      contractId: contract.id,
      itemId: item.id,
      name: "Phát sinh móng",
      estimatedAmount: 30_000_000n,
    },
  });
  const planLine = await db.planLine.create({
    data: { phase: "NOW", name: `Máy lạnh ${tag}`, priceMid: 12_000_000n, priceSaving: 9_000_000n },
  });
  const expense = await db.expense.create({
    data: {
      itemId: item.id,
      vendorId: vendor.id,
      planLineId: planLine.id,
      description: `Trả đợt 1 — ${tag}`,
      amount: 100_000_000n,
      status: "PAID",
    },
  });
  // Ghi lồng nhau KHÔNG được lớp bọc với tới (xem ghi chú cuối lib/project-scope.ts),
  // nên dòng con phải tạo ở mức ngoài cùng.
  const allocation = await db.expenseAllocation.create({
    data: { expenseId: expense.id, milestoneId: milestone.id, amount: 100_000_000n },
  });
  const attachment = await db.attachment.create({
    data: {
      expenseId: expense.id,
      filename: `bien-lai-${tag}.jpg`,
      url: `/u/${tag}.jpg`,
      mime: "image/jpeg",
      size: 1234,
    },
  });
  const auditLog = await db.auditLog.create({
    data: { entity: "Expense", entityId: expense.id, action: "CREATE", summary: `Ghi cho ${tag}` },
  });
  const keywordRule = await db.keywordRule.create({
    data: { keyword: "sơn", itemId: item.id, hits: 3 },
  });
  const shareLink = await db.shareLink.create({
    data: { token: `token-${tag}`, label: `Link của ${tag}` },
  });
  // `Invite` là model thứ 14 mang `projectId`. Nó phải có mặt ở đây vì cả bộ
  // kiểm này chạy theo vòng lặp trên `SCOPED_MODELS`, chứ không theo một danh
  // sách chép tay — thêm một model vào lớp bọc mà quên dựng dữ liệu cho nó thì
  // bài kiểm đỏ ngay, đúng như thiết kế.
  const invite = await db.invite.create({
    data: {
      tokenHash: `hash-moi-${tag}`,
      role: "VIEWER",
      label: `Mời của ${tag}`,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  return {
    projectId,
    groupId: group.id,
    itemId: item.id,
    vendorId: vendor.id,
    contractId: contract.id,
    milestoneId: milestone.id,
    variationId: variation.id,
    expenseId: expense.id,
    allocationId: allocation.id,
    attachmentId: attachment.id,
    planLineId: planLine.id,
    auditLogId: auditLog.id,
    keywordRuleId: keywordRule.id,
    shareLinkId: shareLink.id,
    inviteId: invite.id,
  };
}

let a: Built;
let b: Built;

/** Mặt cắt chung của 13 delegate — đủ để hỏi cùng một câu cho mọi model. */
interface AnyDelegate {
  findMany: (args?: unknown) => Promise<{ projectId: string }[]>;
  findUnique: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  delete: (args: unknown) => Promise<unknown>;
  count: (args?: unknown) => Promise<number>;
}

/** Tên model → delegate tương ứng (`CategoryGroup` → `db.categoryGroup`). */
function delegate(db: PrismaClient, model: string): AnyDelegate {
  const key = model.charAt(0).toLowerCase() + model.slice(1);
  return (db as unknown as Record<string, AnyDelegate>)[key]!;
}

/** Id dòng của model đó trong bộ dữ liệu đã dựng. */
const ROW_ID: Record<string, keyof Built> = {
  CategoryGroup: "groupId",
  Item: "itemId",
  Vendor: "vendorId",
  Contract: "contractId",
  Milestone: "milestoneId",
  Variation: "variationId",
  Expense: "expenseId",
  ExpenseAllocation: "allocationId",
  Attachment: "attachmentId",
  PlanLine: "planLineId",
  AuditLog: "auditLogId",
  KeywordRule: "keywordRuleId",
  ShareLink: "shareLinkId",
  Invite: "inviteId",
};

beforeAll(async () => {
  const url = dungSchema(SCHEMA);
  // Đặt TRƯỚC khi nạp lib/db ở bài dưới: client gắn vào url lúc import.
  process.env.DATABASE_URL = url;

  root = new PrismaClient({ datasources: { db: { url } } });
  ambient = scopeToProject(root, currentProjectId);

  const pa = await root.project.create({ data: { name: "Nhà gia chủ A", budget: 2_500_000_000n } });
  const pb = await root.project.create({ data: { name: "Nhà gia chủ B", budget: 1_800_000_000n } });
  A = projectDbFrom(root, pa.id);
  B = projectDbFrom(root, pb.id);

  a = await build(A, pa.id, "A");
  b = await build(B, pb.id, "B");
}, 180_000);

afterAll(async () => {
  await root?.$disconnect();
  await appDb?.$disconnect();
  await xoaSchema(SCHEMA);
});

describe("Dựng được hai dự án song song", () => {
  it("13 model đều có dòng của cả hai bên", async () => {
    for (const model of SCOPED_MODELS) {
      expect(await delegate(root, model).count(), model).toBe(2);
    }
  });

  it("hai gia chủ cùng có nhà cung cấp tên 'Anh Tuấn', cùng mã hạng mục 'MONG'", async () => {
    expect(await root.vendor.count({ where: { name: "Anh Tuấn" } })).toBe(2);
    expect(await root.item.count({ where: { code: "MONG" } })).toBe(2);
    expect(await root.categoryGroup.count({ where: { code: "1" } })).toBe(2);
    expect(await root.keywordRule.count({ where: { keyword: "sơn" } })).toBe(2);
  });

  it("mọi dòng đều mang projectId thật, không dòng nào mang chuỗi rỗng", async () => {
    for (const model of SCOPED_MODELS) {
      const rows = await delegate(root, model).findMany();
      for (const r of rows) expect([a.projectId, b.projectId]).toContain(r.projectId);
    }
  });
});

describe("A ĐỌC không ra gì của B", () => {
  it("findMany chỉ trả dòng của mình, ở cả 13 model", async () => {
    for (const model of SCOPED_MODELS) {
      const rows = await delegate(A, model).findMany();
      expect(rows.length, model).toBe(1);
      expect(rows[0]!.projectId, model).toBe(a.projectId);
    }
  });

  it("findUnique theo đúng id của B vẫn trả null", async () => {
    for (const [model, key] of Object.entries(ROW_ID)) {
      const row = await delegate(A, model).findUnique({ where: { id: b[key] } });
      expect(row, model).toBeNull();
    }
  });

  it("count và aggregate không cộng tiền của B vào", async () => {
    expect(await A.expense.count()).toBe(1);
    const sum = await A.expense.aggregate({ _sum: { amount: true } });
    expect(sum._sum.amount).toBe(100_000_000n);
    const grouped = await A.expense.groupBy({ by: ["status"], _count: { _all: true } });
    expect(grouped).toHaveLength(1);
    expect(grouped[0]!._count._all).toBe(1);
  });

  it("lọc thẳng theo projectId của B cũng ra rỗng, không bị ghi đè thành của A", async () => {
    // Lớp bọc nối bằng AND chứ không ghi đè: người gọi cố tình trỏ sang dự án
    // khác thì kết quả phải RỖNG, chứ không phải lặng lẽ thành dữ liệu của mình.
    const rows = await A.expense.findMany({ where: { projectId: b.projectId } });
    expect(rows).toHaveLength(0);
  });

  it("`Project` cũng bị lọc — A chỉ thấy đúng dự án của mình", async () => {
    const list = await A.project.findMany();
    expect(list).toHaveLength(1);
    expect(list[0]!.id).toBe(a.projectId);
    expect(await A.project.findFirst()).toMatchObject({ name: "Nhà gia chủ A" });
    expect(await A.project.findUnique({ where: { id: b.projectId } })).toBeNull();
  });

  it("vào bằng khoá ghép mới (projectId, name) cũng không với sang được", async () => {
    const mine = await A.vendor.findFirst({ where: { name: "Anh Tuấn" } });
    expect(mine!.projectId).toBe(a.projectId);
    expect(mine!.id).toBe(a.vendorId);
    expect(mine!.id).not.toBe(b.vendorId);
  });
});

describe("A GHI không chạm được vào B", () => {
  it("create luôn đóng dấu dự án của mình", async () => {
    const row = await A.planLine.create({
      data: { phase: "NOW", name: "Thêm sau", priceMid: 1n, priceSaving: 1n },
    });
    expect(row.projectId).toBe(a.projectId);
    await A.planLine.delete({ where: { id: row.id } });
  });

  it("cố tình truyền projectId của B vào create thì bị NÉM LỖI, không bị lặng lẽ sửa", async () => {
    await expect(
      A.planLine.create({
        data: {
          projectId: b.projectId,
          phase: "NOW",
          name: "Hàng gài",
          priceMid: 1n,
          priceSaving: 1n,
        },
      }),
    ).rejects.toThrow(WrongProjectWriteError);
    expect(await B.planLine.count()).toBe(1);
  });

  it("createMany cũng bị đóng dấu từng dòng", async () => {
    await A.auditLog.createMany({
      data: [
        { entity: "X", entityId: "1", action: "CREATE" },
        { entity: "X", entityId: "2", action: "CREATE" },
      ],
    });
    expect(await A.auditLog.count()).toBe(3);
    expect(await B.auditLog.count()).toBe(1);
    await A.auditLog.deleteMany({ where: { entity: "X" } });
    expect(await A.auditLog.count()).toBe(1);
  });
});

describe("A SỬA không được dòng của B", () => {
  it("update theo đúng id của B ném lỗi, và dòng của B không đổi", async () => {
    for (const [model, key] of Object.entries(ROW_ID)) {
      await expect(
        delegate(A, model).update({ where: { id: b[key] }, data: {} }),
        model,
      ).rejects.toThrow();
    }
    const expense = await B.expense.findUniqueOrThrow({ where: { id: b.expenseId } });
    expect(expense.description).toBe("Trả đợt 1 — B");
    expect(expense.amount).toBe(100_000_000n);
  });

  it("updateMany không rơi một dòng nào của B", async () => {
    const res = await A.expense.updateMany({ data: { note: "A sửa hàng loạt" } });
    expect(res.count).toBe(1);
    const theirs = await B.expense.findUniqueOrThrow({ where: { id: b.expenseId } });
    expect(theirs.note).toBeNull();
  });

  it("A không sửa được cả bản thân dự án của B", async () => {
    await expect(
      A.project.update({ where: { id: b.projectId }, data: { budget: 1n } }),
    ).rejects.toThrow();
    const pb = await root.project.findUniqueOrThrow({ where: { id: b.projectId } });
    expect(pb.budget).toBe(1_800_000_000n);
  });

  it("upsert của A không cướp được dòng của B", async () => {
    await expect(
      A.shareLink.upsert({
        where: { id: b.shareLinkId },
        update: { label: "A chiếm" },
        create: { token: "token-moi-cua-A", label: "A tạo" },
      }),
    ).resolves.toMatchObject({ projectId: a.projectId, label: "A tạo" });
    const theirs = await B.shareLink.findUniqueOrThrow({ where: { id: b.shareLinkId } });
    expect(theirs.label).toBe("Link của B");
    await A.shareLink.delete({ where: { token: "token-moi-cua-A" } });
  });
});

describe("A XOÁ không được dòng của B", () => {
  it("delete theo đúng id của B ném lỗi ở cả 13 model", async () => {
    for (const [model, key] of Object.entries(ROW_ID)) {
      await expect(delegate(A, model).delete({ where: { id: b[key] } }), model).rejects.toThrow();
    }
  });

  it("deleteMany không quét sạch bảng của B", async () => {
    const res = await A.attachment.deleteMany({});
    expect(res.count).toBe(1);
    expect(await B.attachment.count()).toBe(1);
    expect(await root.attachment.count()).toBe(1);
    // trả lại cho các bài sau
    await A.attachment.create({
      data: {
        expenseId: a.expenseId,
        filename: "bien-lai-A.jpg",
        url: "/u/A.jpg",
        mime: "image/jpeg",
        size: 1234,
      },
    });
  });

  it("sau tất cả, dữ liệu của B còn nguyên 13 bảng", async () => {
    for (const model of SCOPED_MODELS) {
      expect(await delegate(B, model).count(), model).toBe(1);
    }
  });
});

describe("QUÊN ngữ cảnh dự án thì hỏng to, không hỏng im", () => {
  it("cả 13 model ném MissingProjectContextError thay vì trả dữ liệu", async () => {
    // Không model nào được miễn, `ShareLink` cũng không: ngoại lệ mù chạy ngầm
    // trong lớp bọc của đợt trước đã bị gỡ.
    for (const model of SCOPED_MODELS) {
      await expect(delegate(ambient, model).findMany(), model).rejects.toThrow(
        MissingProjectContextError,
      );
    }
  });

  it("ném ở cả đường ghi, không chỉ đường đọc", async () => {
    await expect(
      ambient.expense.create({ data: { itemId: a.itemId, description: "lậu", amount: 1n } }),
    ).rejects.toThrow(MissingProjectContextError);
    await expect(ambient.expense.deleteMany({})).rejects.toThrow(MissingProjectContextError);
    await expect(ambient.expense.update({ where: { id: a.expenseId }, data: {} })).rejects.toThrow(
      MissingProjectContextError,
    );
    await expect(ambient.expense.count()).rejects.toThrow(MissingProjectContextError);
    await expect(ambient.project.findFirst()).rejects.toThrow(MissingProjectContextError);
  });

  it("lỗi nói rõ model và thao tác nào quên", async () => {
    await expect(ambient.vendor.findMany()).rejects.toThrow(/prisma\.vendor\.findMany/);
    await expect(ambient.vendor.findMany()).rejects.toThrow(/withProject/);
  });

  it("`prisma` xuất từ lib/db.ts cũng ném — không chỉ client dựng trong bài kiểm", async () => {
    const { prisma, unscopedPrisma } = await import("@/lib/db");
    appDb = unscopedPrisma;
    await expect(prisma.expense.findMany()).rejects.toThrow(MissingProjectContextError);
  });

  it("có withProject thì chạy bình thường, và ra đúng dự án đó", async () => {
    const seen = await withProject(a.projectId, async () => {
      expect(currentProjectId()).toBe(a.projectId);
      return ambient.expense.findMany();
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.projectId).toBe(a.projectId);

    const theirs = await withProject(b.projectId, () => ambient.expense.findMany());
    expect(theirs).toHaveLength(1);
    expect(theirs[0]!.projectId).toBe(b.projectId);

    // Ra khỏi withProject là mất ngữ cảnh ngay.
    expect(currentProjectId()).toBeUndefined();
    await expect(ambient.expense.findMany()).rejects.toThrow(MissingProjectContextError);
  });

  it("lồng withProject thì lớp trong thắng, và lớp ngoài về lại như cũ", async () => {
    await withProject(a.projectId, async () => {
      await withProject(b.projectId, async () => {
        const rows = await ambient.expense.findMany();
        expect(rows[0]!.projectId).toBe(b.projectId);
      });
      const rows = await ambient.expense.findMany();
      expect(rows[0]!.projectId).toBe(a.projectId);
    });
  });
});

describe("Lỗ hổng đã biết — ghi lại bằng bài kiểm, để đợt sau không tưởng là đã kín", () => {
  it("ShareLink nay bị lọc như mọi model khác — ngoại lệ cũ đã gỡ", async () => {
    await expect(ambient.shareLink.findMany()).rejects.toThrow(MissingProjectContextError);
    await withProject(a.projectId, async () => {
      expect(await ambient.shareLink.findMany()).toHaveLength(1);
      expect(await ambient.shareLink.findUnique({ where: { token: "token-B" } })).toBeNull();
    });
  });

  it("tra token vẫn phải đi bằng client không bọc — đúng hai chỗ trong cây mã", async () => {
    // `lib/auth.ts` và `app/share/[token]/route.ts`: tra token LÀ cách tìm ra
    // dự án. Nay nó viết rõ tại chỗ chứ không còn là ngoại lệ ngầm trong lớp bọc.
    const link = await root.shareLink.findUnique({ where: { token: "token-B" } });
    expect(link!.projectId).toBe(b.projectId);
  });

  it("đọc lồng nhau qua quan hệ vẫn KHÔNG được lọc lại — nhưng nay vô hại", async () => {
    // Lớp bọc vẫn không với tới `include`. Khác đợt trước ở chỗ: nay khoá ngoại
    // ghép `(projectId, id)` khiến dòng con trỏ chéo dự án KHÔNG tồn tại được,
    // nên cái không được lọc cũng không còn gì để lọc. Xem khối
    // "Khoá ngoại ghép" bên dưới để thấy database tự từ chối.
    const item = await A.item.findUniqueOrThrow({
      where: { id: a.itemId },
      include: { expenses: true },
    });
    expect(item.expenses).toHaveLength(1);
    expect(item.expenses[0]!.projectId).toBe(a.projectId);
  });

  it("$queryRaw KHÔNG đi qua lớp bọc — thấy sạch cả hai dự án", async () => {
    const rows = await A.$queryRaw<{ n: bigint | number }[]>`SELECT COUNT(*) AS n FROM "Expense"`;
    expect(Number(rows[0]!.n)).toBe(2);
  });

  it("client KHÔNG bọc vẫn thấy mọi dự án — nó tồn tại cho seed và sao lưu", async () => {
    expect(await root.expense.count()).toBe(2);
  });

  it("bỏ qua lớp bọc mà tạo dòng thì khoá ngoại từ chối chuỗi rỗng", async () => {
    await expect(
      root.planLine.create({
        data: { phase: "NOW", name: "Mồ côi", priceMid: 1n, priceSaving: 1n },
      }),
    ).rejects.toThrow();
  });
});

/**
 * Khoá ngoại ghép `(projectId, id)`.
 *
 * Mọi bài ở đây đi bằng `root` — client KHÔNG bọc. Đó là cả điểm của khối này:
 * lớp bọc lách được (ai cũng import được `unscopedPrisma`), khoá ngoại thì
 * không. Nếu các bài này xanh thì ranh giới dự án nằm trong database, chứ
 * không nằm trong kỷ luật của người viết mã.
 */
describe("Khoá ngoại ghép — database tự chặn trỏ chéo dự án", () => {
  it("tạo Expense ở A trỏ itemId sang Item của B: database từ chối", async () => {
    await expect(
      root.expense.create({
        data: {
          projectId: a.projectId,
          itemId: b.itemId, // hạng mục của NHÀ KHÁC
          description: "Lẽ ra không tồn tại được",
          amount: 1_000_000n,
          status: "PAID",
        },
      }),
    ).rejects.toThrow();
  });

  it("sửa Expense của A để trỏ sang Item của B: cũng bị từ chối", async () => {
    await expect(
      root.expense.update({ where: { id: a.expenseId }, data: { itemId: b.itemId } }),
    ).rejects.toThrow();
    const sau = await root.expense.findUniqueOrThrow({ where: { id: a.expenseId } });
    expect(sau.itemId).toBe(a.itemId);
  });

  it("cả 9 quan hệ tuỳ chọn lẫn bắt buộc đều không trỏ chéo được", async () => {
    const thu: { ten: string; chay: () => Promise<unknown> }[] = [
      { ten: "Item.group", chay: () => root.item.update({ where: { id: a.itemId }, data: { groupId: b.groupId } }) },
      { ten: "Contract.vendor", chay: () => root.contract.update({ where: { id: a.contractId }, data: { vendorId: b.vendorId } }) },
      { ten: "Contract.item", chay: () => root.contract.update({ where: { id: a.contractId }, data: { itemId: b.itemId } }) },
      { ten: "Contract.group", chay: () => root.contract.update({ where: { id: a.contractId }, data: { groupId: b.groupId } }) },
      { ten: "Milestone.contract", chay: () => root.milestone.update({ where: { id: a.milestoneId }, data: { contractId: b.contractId } }) },
      { ten: "Milestone.item", chay: () => root.milestone.update({ where: { id: a.milestoneId }, data: { itemId: b.itemId } }) },
      { ten: "Variation.contract", chay: () => root.variation.update({ where: { id: a.variationId }, data: { contractId: b.contractId } }) },
      { ten: "Variation.item", chay: () => root.variation.update({ where: { id: a.variationId }, data: { itemId: b.itemId } }) },
      { ten: "Expense.vendor", chay: () => root.expense.update({ where: { id: a.expenseId }, data: { vendorId: b.vendorId } }) },
      { ten: "Expense.milestone", chay: () => root.expense.update({ where: { id: a.expenseId }, data: { milestoneId: b.milestoneId } }) },
      { ten: "Expense.variation", chay: () => root.expense.update({ where: { id: a.expenseId }, data: { variationId: b.variationId } }) },
      { ten: "Expense.planLine", chay: () => root.expense.update({ where: { id: a.expenseId }, data: { planLineId: b.planLineId } }) },
      { ten: "ExpenseAllocation.expense", chay: () => root.expenseAllocation.update({ where: { id: a.allocationId }, data: { expenseId: b.expenseId } }) },
      { ten: "ExpenseAllocation.milestone", chay: () => root.expenseAllocation.update({ where: { id: a.allocationId }, data: { milestoneId: b.milestoneId } }) },
      { ten: "ExpenseAllocation.variation", chay: () => root.expenseAllocation.update({ where: { id: a.allocationId }, data: { variationId: b.variationId } }) },
      { ten: "Attachment.expense", chay: () => root.attachment.update({ where: { id: a.attachmentId }, data: { expenseId: b.expenseId } }) },
      { ten: "PlanLine.item", chay: () => root.planLine.update({ where: { id: a.planLineId }, data: { itemId: b.itemId } }) },
      { ten: "KeywordRule.item", chay: () => root.keywordRule.update({ where: { id: a.keywordRuleId }, data: { itemId: b.itemId } }) },
      { ten: "Expense.item", chay: () => root.expense.update({ where: { id: a.expenseId }, data: { itemId: b.itemId } }) },
    ];
    const lot: string[] = [];
    for (const { ten, chay } of thu) {
      try {
        await chay();
        lot.push(ten);
      } catch {
        /* đúng như mong đợi: database chặn */
      }
    }
    expect(lot).toEqual([]);
    expect(thu).toHaveLength(19);
  });
});

/**
 * Xoá dòng cha — chỗ `SetNull` phải nhường chỗ cho `NoAction`.
 *
 * Hành vi người dùng thấy đổi ở đâu, ghi lại bằng bài kiểm chứ không bằng một
 * đoạn văn. Lưu ý: `Expense.item` vốn đã là `Cascade` từ trước, không phải
 * `SetNull`, nên xoá hạng mục vẫn cuốn theo khoản chi y như cũ.
 */
describe("Xoá dòng cha sau khi khoá ngoại thành ghép", () => {
  let C: PrismaClient;
  let duAnC = "";
  let itemC = "";
  let itemCoKeHoach = "";
  let planLineC = "";
  let expenseKeHoach = "";

  beforeAll(async () => {
    const pc = await root.project.create({ data: { name: "Nhà gia chủ C", budget: 1n } });
    duAnC = pc.id;
    C = projectDbFrom(root, pc.id);
    const g = await C.categoryGroup.create({ data: { code: "1", name: "Nhóm C" } });

    // Đúng tình huống đề bài: một hạng mục, 20 khoản chi trỏ vào.
    const it1 = await C.item.create({ data: { groupId: g.id, code: "MONG", name: "Móng C" } });
    itemC = it1.id;
    for (let i = 0; i < 20; i++) {
      await C.expense.create({
        data: { itemId: it1.id, description: `Khoản ${i}`, amount: 1_000_000n, status: "PAID" },
      });
    }

    // Hạng mục thứ hai: có một dòng kế hoạch trỏ vào (quan hệ tuỳ chọn, trước
    // đây là SetNull — đây mới là chỗ hành vi thật sự đổi).
    const it2 = await C.item.create({ data: { groupId: g.id, code: "DIEN", name: "Điện C" } });
    itemCoKeHoach = it2.id;
    const pl = await C.planLine.create({
      data: { phase: "NOW", name: "Máy lạnh C", itemId: it2.id, priceMid: 1n, priceSaving: 1n },
    });
    planLineC = pl.id;
    const e = await C.expense.create({
      data: { itemId: it2.id, planLineId: pl.id, description: "Mua máy lạnh", amount: 9n },
    });
    expenseKeHoach = e.id;
  }, 60_000);

  it("xoá hạng mục có 20 khoản chi: cuốn theo cả 20, y như trước đợt này", async () => {
    // `Expense.item` là Cascade cả trước lẫn sau, chỉ khác là nay nó ghép
    // `(projectId, itemId)`. Không có đường nào trên giao diện gọi tới nó —
    // giao diện chỉ có `setItemArchived` (lưu trữ), không có xoá hạng mục.
    await expect(root.item.delete({ where: { id: itemC } })).resolves.toBeTruthy();
    expect(await root.expense.count({ where: { itemId: itemC } })).toBe(0);
  });

  it("xoá hạng mục còn dòng kế hoạch trỏ tới: nay BỊ CHẶN, trước thì gỡ liên kết", async () => {
    // Đây là thay đổi hành vi thật sự: `PlanLine.item` từ `SetNull` sang
    // `NoAction`. Trước: xoá được, `planLine.itemId` thành null. Nay: database
    // từ chối, và quan trọng hơn — KHÔNG dòng nào mất `projectId`.
    await expect(root.item.delete({ where: { id: itemCoKeHoach } })).rejects.toThrow();

    const pl = await root.planLine.findUniqueOrThrow({ where: { id: planLineC } });
    expect(pl.itemId).toBe(itemCoKeHoach);
    expect(pl.projectId).toBe(duAnC);
  });

  it("xoá dòng kế hoạch: phải gỡ liên kết trước, đúng như deletePlanLine làm", async () => {
    // Cú xoá trần bị chặn vì khoản chi còn trỏ tới.
    await expect(root.planLine.delete({ where: { id: planLineC } })).rejects.toThrow();

    // `deletePlanLine` trong lib/actions/plan.ts gỡ `planLineId` rồi mới xoá.
    await root.expense.updateMany({ where: { planLineId: planLineC }, data: { planLineId: null } });
    await expect(root.planLine.delete({ where: { id: planLineC } })).resolves.toBeTruthy();

    // Khoản chi ở lại, mất liên kết, GIỮ NGUYÊN projectId — đúng hành vi cũ
    // của SetNull, nhưng không kéo theo `projectId` xuống null.
    const e = await root.expense.findUniqueOrThrow({ where: { id: expenseKeHoach } });
    expect(e.planLineId).toBeNull();
    expect(e.projectId).toBe(duAnC);
  });

  it("xoá cả dự án vẫn xoá dây chuyền được — NoAction kiểm ở cuối câu lệnh", async () => {
    // Nếu 9 quan hệ kia dùng `Restrict` thay vì `NoAction` thì chính cú xoá này
    // sẽ bị chặn nhầm, tuỳ thứ tự bảng. Đã thử trên SQLite thật, cả hai chiều;
    // bài này giờ chạy trên Postgres và vẫn đi qua.
    await expect(root.project.delete({ where: { id: duAnC } })).resolves.toBeTruthy();
    expect(await root.expense.count({ where: { projectId: duAnC } })).toBe(0);
    expect(await root.item.count({ where: { projectId: duAnC } })).toBe(0);
    expect(await root.planLine.count({ where: { projectId: duAnC } })).toBe(0);
  });
});

describe("Giao dịch cũng được lọc", () => {
  it("$transaction dạng mảng giữ nguyên ngữ cảnh", async () => {
    const [mine, theirs] = await A.$transaction([
      A.expense.count(),
      A.vendor.findMany({ where: { name: "Anh Tuấn" } }),
    ]);
    expect(mine).toBe(1);
    expect(theirs).toHaveLength(1);
    expect(theirs[0]!.projectId).toBe(a.projectId);
  });

  it("$transaction tương tác: `tx` bên trong vẫn bị lọc", async () => {
    const n = await A.$transaction(async (tx) => {
      const created = await tx.planLine.create({
        data: { phase: "NOW", name: "Trong giao dịch", priceMid: 1n, priceSaving: 1n },
      });
      expect(created.projectId).toBe(a.projectId);
      const count = await tx.planLine.count();
      await tx.planLine.delete({ where: { id: created.id } });
      return count;
    });
    expect(n).toBe(2);
    expect(await B.planLine.count()).toBe(1);
  });
});

describe("Sao lưu và khôi phục cũng nằm trong ranh giới dự án", () => {
  // Để CUỐI file: khôi phục xoá-rồi-ghi, nên nó phá dữ liệu các bài trên.
  it("bản sao lưu của A không chứa một dòng nào của B", async () => {
    const backup = await exportBackup(A);
    const ids = Object.values(backup.rows)
      .flat()
      .map((r) => (r as { projectId?: string }).projectId)
      .filter((v): v is string => typeof v === "string");

    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids)).toEqual(new Set([a.projectId]));

    // Dòng `project` không mang projectId, nên kiểm riêng: đúng một nhà.
    expect(backup.rows.project).toHaveLength(1);
    expect((backup.rows.project![0] as { id: string }).id).toBe(a.projectId);
  });

  it("khôi phục xoá-rồi-ghi chỉ chạm dữ liệu của A, B còn nguyên", async () => {
    const backup = await exportBackup(A);
    // Thêm một dòng rác vào A rồi khôi phục: dòng rác phải biến mất…
    await A.planLine.create({
      data: { phase: "NOW", name: "Rác, khôi phục xong phải hết", priceMid: 1n, priceSaving: 1n },
    });
    expect(await A.planLine.count()).toBe(2);

    await restoreBackup(JSON.parse(backupToJson(backup)), A);

    expect(await A.planLine.count()).toBe(1);
    // …còn B thì không ai đụng tới.
    for (const model of SCOPED_MODELS) {
      expect(await delegate(B, model).count(), model).toBe(1);
    }
  });

  it("khôi phục bản sao lưu của NHÀ KHÁC thì hỏng to, không trộn sổ", async () => {
    const cuaB = await exportBackup(B);
    // Dòng `project` trong file mang id của B; dữ liệu con thì bị đóng dấu id
    // của A. Khoá ngoại không cho, và cả giao dịch quay lại.
    await expect(restoreBackup(JSON.parse(backupToJson(cuaB)), A)).rejects.toThrow();

    // Sau cú hỏng, cả hai nhà vẫn còn nguyên.
    expect(await root.project.count()).toBe(2);
    for (const model of SCOPED_MODELS) {
      expect(await delegate(B, model).count(), model).toBe(1);
    }
  });
});
