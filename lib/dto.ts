import "server-only";
import { prisma } from "./db";
import { withCurrentProject } from "./auth";

/**
 * Dữ liệu tham chiếu gửi xuống client (số tiền là number — VND luôn < 2^53).
 * Dùng cho Nhập nhanh, ô chọn hạng mục, ô chọn nhà cung cấp.
 */

export interface ItemRef {
  id: string;
  code: string;
  name: string;
  groupCode: string;
  groupName: string;
}

export interface VendorRef {
  id: string;
  name: string;
  type: string;
  status: string;
}

export interface KeywordRuleRef {
  keyword: string;
  itemId: string;
  hits: number;
}

/**
 * Khoản chi đang MỞ: chưa có giá, hoặc là dòng tạm tính.
 *
 * Gửi xuống Nhập nhanh để nó nhận ra "thiên phát đợt 8 đã thanh toán
 * 16.944.818" là giá chốt của dòng đang treo, chứ không phải một đợt hàng
 * mới. Xem `lib/parse/khop-khoan-mo.ts`.
 */
export interface KhoanMoRef {
  id: string;
  description: string;
  itemId: string;
  vendorId: string | null;
  vendorName: string | null;
  amount: number | null;
  isEstimate: boolean;
}

export interface RefData {
  items: ItemRef[];
  vendors: VendorRef[];
  rules: KeywordRuleRef[];
  khoanMo: KhoanMoRef[];
}

export async function loadRefData(): Promise<RefData> {
  return withCurrentProject(async () => {
    const [items, vendors, rules] = await Promise.all([
      prisma.item.findMany({
        where: { archived: false },
        orderBy: { sortOrder: "asc" },
        select: { id: true, code: true, name: true, group: { select: { code: true, name: true } } },
      }),
      prisma.vendor.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true, type: true, status: true },
      }),
      prisma.keywordRule.findMany({ select: { keyword: true, itemId: true, hits: true } }),
    ]);

    // Chỉ những khoản còn treo: chưa có giá, hoặc tạm tính. Danh sách này
    // luôn ngắn (sổ thật có 2 dòng), nên gửi cả xuống client là rẻ.
    const khoanMo = await prisma.expense.findMany({
      where: { deletedAt: null, OR: [{ amount: null }, { isEstimate: true }] },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        description: true,
        itemId: true,
        vendorId: true,
        amount: true,
        isEstimate: true,
        vendor: { select: { name: true } },
      },
    });

    return {
      items: items.map((i) => ({
        id: i.id,
        code: i.code,
        name: i.name,
        groupCode: i.group.code,
        groupName: i.group.name,
      })),
      vendors,
      rules,
      khoanMo: khoanMo.map((e) => ({
        id: e.id,
        description: e.description,
        itemId: e.itemId,
        vendorId: e.vendorId,
        vendorName: e.vendor?.name ?? null,
        amount: e.amount === null ? null : Number(e.amount),
        isEstimate: e.isEstimate,
      })),
    };
  });
}
