import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { dungSchema, xoaSchema } from "../pg-schema";
import { projectDbFrom } from "@/lib/project-scope";
import {
  lienKetKhiSua,
  locTheoHangMuc,
  suyRaLienKet,
  type TraCuuLienKet,
} from "@/lib/actions/lien-ket-moc";

/**
 * Lỗi 2026-12-31: chủ nhà nhập "tạm ứng nhà thầu giai đoạn 10 – 161 tr" bằng ô
 * nhập nhanh. Hạng mục đúng, nhà thầu đúng, nhưng không có `milestoneId` —
 * nên hợp đồng cấp nhóm không nhận, mốc vẫn hiện "đợt tiếp theo", và 161
 * triệu nằm trong sổ mà không thuộc về đâu.
 *
 * Nửa trên: luật suy ra, kiểm bằng tra cứu giả.
 * Nửa dưới: chạy trên Postgres thật, vì câu hỏi "đúng một mốc hay nhiều mốc"
 * chỉ có nghĩa khi hỏi database thật, với hợp đồng vỡ nằm lẫn trong đó.
 */

const SCHEMA = "test_moc";

function traGia(mocs: string[], phatSinh: string[] = []): TraCuuLienKet {
  return {
    mocTheoHangMuc: async () => mocs,
    phatSinhTheoHangMuc: async () => phatSinh,
  };
}

describe("Luật suy ra liên kết", () => {
  it("hạng mục ứng đúng một mốc thì tự gắn vào mốc đó", async () => {
    const lk = await suyRaLienKet(traGia(["moc-10"]), { itemId: "muc-2-10" });
    expect(lk).toEqual({ milestoneId: "moc-10", variationId: null });
  });

  it("hạng mục ứng HAI mốc thì không đoán bừa", async () => {
    // Ghi vào nhầm đợt tệ hơn là chưa gắn: số sai trông vẫn như số đúng.
    expect(await suyRaLienKet(traGia(["moc-a", "moc-b"]), { itemId: "muc" })).toBeNull();
  });

  it("không mốc nào nhưng đúng một phát sinh thì gắn phát sinh", async () => {
    const lk = await suyRaLienKet(traGia([], ["ps-cau-thang"]), { itemId: "muc-2-6" });
    expect(lk).toEqual({ milestoneId: null, variationId: "ps-cau-thang" });
  });

  it("không mốc, không phát sinh thì để nguyên", async () => {
    expect(await suyRaLienKet(traGia([]), { itemId: "muc-le" })).toBeNull();
  });

  it("người dùng đã chỉ rõ mốc thì KHÔNG ghi đè", async () => {
    // Trang hợp đồng và trợ lý đều gửi mốc tường minh. Suy ra mà đè lên lựa
    // chọn của người dùng là tự cho mình đúng hơn họ.
    const lk = await suyRaLienKet(traGia(["moc-khac"]), {
      itemId: "muc",
      milestoneId: "moc-nguoi-dung-chon",
    });
    expect(lk).toBeNull();
  });

  it("đã chỉ rõ phát sinh thì cũng không ghi đè", async () => {
    expect(
      await suyRaLienKet(traGia(["moc-khac"]), { itemId: "muc", variationId: "ps-nguoi-chon" }),
    ).toBeNull();
  });

  it("không có hạng mục thì không tra cứu gì", async () => {
    let daGoi = false;
    const tra: TraCuuLienKet = {
      mocTheoHangMuc: async () => {
        daGoi = true;
        return [];
      },
      phatSinhTheoHangMuc: async () => [],
    };
    expect(await suyRaLienKet(tra, { itemId: "" })).toBeNull();
    expect(daGoi).toBe(false);
  });
});

describe("Sửa khoản chi không được xoá liên kết nó không biết tới", () => {
  it("form sổ chi không gửi ba khoá liên kết → không khoá nào bị ghi", () => {
    // Đúng payload của components/expenses/expense-dialog.tsx.
    expect(lienKetKhiSua({})).toEqual({});
  });

  it("gửi null rõ ràng thì xoá được", () => {
    expect(lienKetKhiSua({ milestoneId: null })).toEqual({ milestoneId: null });
  });

  it("gửi giá trị thì ghi giá trị", () => {
    expect(lienKetKhiSua({ milestoneId: "moc-7", planLineId: "dong-ke-hoach" })).toEqual({
      milestoneId: "moc-7",
      planLineId: "dong-ke-hoach",
    });
  });
});

describe("Tra cứu thật trên Postgres", () => {
  let root: PrismaClient;
  let db: PrismaClient;
  let tra: TraCuuLienKet;
  const muc: Record<string, string> = {};

  beforeAll(async () => {
    const url = dungSchema(SCHEMA);
    root = new PrismaClient({ datasources: { db: { url } } });
    const p = await root.project.create({ data: { name: "Nhà thử", budget: 2_500_000_000n } });
    db = projectDbFrom(root, p.id);

    const nhom = await db.categoryGroup.create({
      data: { code: "2", name: "HĐ TRỌN GÓI", sortOrder: 0, budget: 1_610_000_000n },
    });
    const taoMuc = async (code: string, ten: string) => {
      const i = await db.item.create({
        data: { groupId: nhom.id, code, name: ten, budget: 161_000_000n },
      });
      muc[code] = i.id;
      return i.id;
    };
    const m10 = await taoMuc("2.10", "Tạm ứng giai đoạn 10");
    const m6 = await taoMuc("2.6", "Phát sinh cầu thang");
    const mLe = await taoMuc("9.9", "Mục lẻ không thuộc hợp đồng");
    const mVo = await taoMuc("7.2", "Nội thất gỗ tự nhiên");
    const mDoi = await taoMuc("8.8", "Mục dính hai mốc");

    const tho = await db.vendor.create({ data: { name: "Thầu chính", type: "CONTRACTOR" } });
    const hd = await db.contract.create({
      data: { vendorId: tho.id, groupId: nhom.id, title: "HĐ trọn gói", baseValue: 1_610_000_000n },
    });
    await db.milestone.create({
      data: { contractId: hd.id, itemId: m10, name: "Tạm ứng giai đoạn 10", plannedAmount: 161_000_000n },
    });
    await db.variation.create({
      data: { contractId: hd.id, itemId: m6, name: "Phát sinh cầu thang", estimatedAmount: 176_514_858n },
    });
    // Một hạng mục dính hai mốc — chỗ duy nhất được phép không đoán.
    await db.milestone.create({
      data: { contractId: hd.id, itemId: mDoi, name: "Đợt A", plannedAmount: 10_000_000n },
    });
    await db.milestone.create({
      data: { contractId: hd.id, itemId: mDoi, name: "Đợt B", plannedAmount: 20_000_000n },
    });

    // Hợp đồng VỠ, có mốc hẳn hoi.
    const thoVo = await db.vendor.create({ data: { name: "Thầu gỗ bỏ trốn", type: "CONTRACTOR" } });
    const hdVo = await db.contract.create({
      data: {
        vendorId: thoVo.id,
        itemId: mVo,
        title: "HĐ nội thất gỗ tự nhiên",
        baseValue: 150_000_000n,
        status: "TERMINATED_DEFAULT",
      },
    });
    await db.milestone.create({
      data: { contractId: hdVo.id, itemId: mVo, name: "Đợt 1", plannedAmount: 71_000_000n },
    });

    tra = {
      async mocTheoHangMuc(itemId) {
        const rows = await db.milestone.findMany({
          where: locTheoHangMuc(itemId),
          select: { id: true },
          take: 2,
        });
        return rows.map((r) => r.id);
      },
      async phatSinhTheoHangMuc(itemId) {
        const rows = await db.variation.findMany({
          where: locTheoHangMuc(itemId),
          select: { id: true },
          take: 2,
        });
        return rows.map((r) => r.id);
      },
    };
  }, 180_000);

  afterAll(async () => {
    await root?.$disconnect();
    await xoaSchema(SCHEMA);
  });

  it("đúng khoản chi gây lỗi: hạng mục 2.10 tìm ra mốc giai đoạn 10", async () => {
    const lk = await suyRaLienKet(tra, { itemId: muc["2.10"]! });
    expect(lk?.milestoneId).toBeTruthy();
    const moc = await db.milestone.findUnique({ where: { id: lk!.milestoneId! } });
    expect(moc?.name).toBe("Tạm ứng giai đoạn 10");
  });

  it("hạng mục của phát sinh thì ra phát sinh, không ra mốc", async () => {
    const lk = await suyRaLienKet(tra, { itemId: muc["2.6"]! });
    expect(lk?.milestoneId).toBeNull();
    const ps = await db.variation.findUnique({ where: { id: lk!.variationId! } });
    expect(ps?.name).toBe("Phát sinh cầu thang");
  });

  it("mốc của hợp đồng VỠ không được tự nhận tiền mới", async () => {
    // Tiền mua gỗ làm lại không phải tiền trả cho kẻ đã bỏ trốn. Gắn vào đó
    // là làm phình con số thất thoát.
    expect(await suyRaLienKet(tra, { itemId: muc["7.2"]! })).toBeNull();
  });

  it("hạng mục dính hai mốc thì để trống", async () => {
    expect(await suyRaLienKet(tra, { itemId: muc["8.8"]! })).toBeNull();
  });

  it("hạng mục ngoài mọi hợp đồng thì để trống", async () => {
    expect(await suyRaLienKet(tra, { itemId: muc["9.9"]! })).toBeNull();
  });
});
