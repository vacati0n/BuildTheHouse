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

export interface RefData {
  items: ItemRef[];
  vendors: VendorRef[];
  rules: KeywordRuleRef[];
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
    };
  });
}
