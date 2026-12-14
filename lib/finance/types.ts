/**
 * Kiểu dữ liệu thuần cho lớp tính toán.
 * KHÔNG import Prisma ở đây — lib/finance phải chạy được trong unit test không cần DB.
 * Mọi số tiền là bigint VND. `null` nghĩa là "chưa có giá".
 */

export type ExpenseStatus = "PAID" | "UNPAID";
export type ExpenseKind = "NORMAL" | "LOSS" | "RECOVERY";
export type ContractStatus = "ACTIVE" | "COMPLETED" | "TERMINATED_DEFAULT";
export type MilestoneKind = "ADVANCE" | "HANDOVER" | "RETENTION";
export type VariationStatus = "ESTIMATED" | "SETTLED";
export type PlanPhase = "NOW" | "INSTALL" | "MOVE_IN";
export type PlanStatus = "TODO" | "DONE" | "DEFERRED";
export type VendorType = "CONTRACTOR" | "SUPPLIER" | "WORKER" | "OTHER";
export type VendorStatus = "ACTIVE" | "DEFAULTED" | "CLOSED";

export const PHASE_LABEL: Record<PlanPhase, string> = {
  NOW: "Ngay bây giờ",
  INSTALL: "Lắp thiết bị",
  MOVE_IN: "Trước khi dọn vào",
};

export const MILESTONE_KIND_LABEL: Record<MilestoneKind, string> = {
  ADVANCE: "Tạm ứng",
  HANDOVER: "Bàn giao",
  RETENTION: "Bảo hành giữ lại",
};

export interface FinProject {
  id: string;
  name: string;
  budget: bigint;
  currency: string;
  contingencyPct: number;
  nearLimitPct: number;
}

export interface FinGroup {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  budget: bigint | null;
}

export interface FinItem {
  id: string;
  groupId: string;
  code: string;
  name: string;
  budget: bigint | null;
  note: string | null;
  archived: boolean;
  sortOrder: number;
}

export interface FinVendor {
  id: string;
  name: string;
  type: VendorType;
  status: VendorStatus;
  phone: string | null;
  note: string | null;
}

export interface FinContract {
  id: string;
  vendorId: string;
  itemId: string | null;
  groupId: string | null;
  title: string;
  baseValue: bigint;
  status: ContractStatus;
  signedAt: Date | null;
  terminatedAt: Date | null;
  handoverAt: Date | null;
  note: string | null;
}

export interface FinMilestone {
  id: string;
  contractId: string;
  itemId: string | null;
  name: string;
  plannedAmount: bigint;
  kind: MilestoneKind;
  dueDate: Date | null;
  sortOrder: number;
}

export interface FinVariation {
  id: string;
  contractId: string;
  itemId: string | null;
  name: string;
  estimatedAmount: bigint;
  finalAmount: bigint | null;
  status: VariationStatus;
  sortOrder: number;
}

export interface FinAllocation {
  id: string;
  expenseId: string;
  milestoneId: string | null;
  variationId: string | null;
  amount: bigint;
}

export interface FinExpense {
  id: string;
  date: Date | null;
  itemId: string;
  vendorId: string | null;
  description: string;
  /** null = đã lấy hàng, chưa biết giá. Không cộng vào bất kỳ tổng nào. */
  amount: bigint | null;
  status: ExpenseStatus;
  isEstimate: boolean;
  isDeposit: boolean;
  kind: ExpenseKind;
  milestoneId: string | null;
  variationId: string | null;
  planLineId: string | null;
  note: string | null;
  allocations: FinAllocation[];
}

export interface FinPlanLine {
  id: string;
  phase: PlanPhase;
  itemId: string | null;
  name: string;
  groupLabel: string | null;
  qty: number;
  unit: string;
  priceMid: bigint;
  priceSaving: bigint;
  deferrable: boolean;
  status: PlanStatus;
  note: string | null;
  sortOrder: number;
}

/** Toàn bộ dữ liệu cần để tính mọi chỉ số. Đọc 1 lần, tính nhiều lần. */
export interface Snapshot {
  project: FinProject;
  groups: FinGroup[];
  items: FinItem[];
  vendors: FinVendor[];
  contracts: FinContract[];
  milestones: FinMilestone[];
  variations: FinVariation[];
  expenses: FinExpense[];
  planLines: FinPlanLine[];
}
