import { matches } from "./text";
import type { FinExpense } from "./finance/types";

/** Bộ lọc sổ chi (mục 6.2) — thuần, test được. */

export type ExpenseStatusFilter =
  | "ALL"
  | "PAID"
  | "UNPAID"
  | "NO_PRICE"
  | "ESTIMATE"
  | "DEPOSIT";

export const STATUS_FILTER_LABEL: Record<ExpenseStatusFilter, string> = {
  ALL: "Tất cả",
  PAID: "Đã thanh toán",
  UNPAID: "Chưa thanh toán",
  NO_PRICE: "Chưa có giá",
  ESTIMATE: "Tạm tính",
  DEPOSIT: "Cọc",
};

export interface ExpenseFilter {
  q?: string;
  itemId?: string;
  groupId?: string;
  vendorId?: string;
  status?: ExpenseStatusFilter;
  from?: string;
  to?: string;
  min?: number;
  max?: number;
}

export function parseExpenseFilter(sp: Record<string, string | string[] | undefined>): ExpenseFilter {
  const one = (k: string): string | undefined => {
    const v = sp[k];
    const s = Array.isArray(v) ? v[0] : v;
    return s && s.length > 0 ? s : undefined;
  };
  const num = (k: string): number | undefined => {
    const s = one(k);
    if (!s) return undefined;
    const n = Number(s.replace(/[^\d]/g, ""));
    return Number.isFinite(n) ? n : undefined;
  };
  const status = one("status") as ExpenseStatusFilter | undefined;
  return {
    q: one("q"),
    itemId: one("itemId"),
    groupId: one("groupId"),
    vendorId: one("vendorId"),
    status: status && status in STATUS_FILTER_LABEL ? status : "ALL",
    from: one("from"),
    to: one("to"),
    min: num("min"),
    max: num("max"),
  };
}

export function filterExpenses(
  expenses: FinExpense[],
  filter: ExpenseFilter,
  itemGroup: (itemId: string) => string | undefined,
  itemLabel: (itemId: string) => string,
): FinExpense[] {
  const from = filter.from ? new Date(filter.from) : null;
  const to = filter.to ? new Date(`${filter.to}T23:59:59`) : null;
  const min = filter.min === undefined ? null : BigInt(filter.min);
  const max = filter.max === undefined ? null : BigInt(filter.max);

  return expenses.filter((e) => {
    if (filter.itemId && e.itemId !== filter.itemId) return false;
    if (filter.groupId && itemGroup(e.itemId) !== filter.groupId) return false;
    if (filter.vendorId && e.vendorId !== filter.vendorId) return false;

    switch (filter.status) {
      case "PAID":
        if (e.status !== "PAID") return false;
        break;
      case "UNPAID":
        if (e.status !== "UNPAID" || e.amount === null) return false;
        break;
      case "NO_PRICE":
        if (e.amount !== null) return false;
        break;
      case "ESTIMATE":
        if (!e.isEstimate) return false;
        break;
      case "DEPOSIT":
        if (!e.isDeposit) return false;
        break;
      default:
        break;
    }

    if (from || to) {
      if (!e.date) return false;
      if (from && e.date < from) return false;
      if (to && e.date > to) return false;
    }

    if (min !== null && (e.amount === null || e.amount < min)) return false;
    if (max !== null && (e.amount === null || e.amount > max)) return false;

    if (filter.q) {
      const hay = `${e.description} ${e.note ?? ""} ${itemLabel(e.itemId)}`;
      if (!matches(hay, filter.q)) return false;
    }

    return true;
  });
}

export function isFilterActive(f: ExpenseFilter): boolean {
  return Boolean(
    f.q ||
      f.itemId ||
      f.groupId ||
      f.vendorId ||
      (f.status && f.status !== "ALL") ||
      f.from ||
      f.to ||
      f.min !== undefined ||
      f.max !== undefined,
  );
}
