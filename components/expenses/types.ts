/** Dòng sổ chi gửi xuống client — tiền là number (VND < 2^53). */
export interface ExpenseRow {
  id: string;
  date: string | null;
  description: string;
  amount: number | null;
  status: "PAID" | "UNPAID";
  isDeposit: boolean;
  isEstimate: boolean;
  kind: "NORMAL" | "LOSS" | "RECOVERY";
  note: string | null;
  itemId: string;
  itemCode: string;
  itemName: string;
  groupCode: string;
  vendorId: string | null;
  vendorName: string | null;
  planLineId: string | null;
  planLineName: string | null;
  linkedLabel: string | null;
  attachmentCount: number;
}
