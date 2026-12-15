import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Money } from "@/components/ui/money";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import type { ExpenseRow } from "@/components/expenses/types";

/**
 * Tám khoản chi mới nhất, trình bày như một trang sổ.
 *
 * Ở màn hẹp, cột Ngày thụt xuống thành dòng chú thích dưới nội dung chứ
 * không biến mất và cũng không đẩy bảng ra cuộn ngang. Cột tiền giữ
 * nguyên mép phải ở mọi khổ màn, nên lúc nào cũng quét dọc được.
 */
export function RecentExpenses({ rows }: { rows: ExpenseRow[] }) {
  return (
    <Card>
      <CardHeader
        title="Khoản chi gần đây"
        action={
          <Link
            href="/expenses"
            className="-my-2 inline-flex min-h-11 items-center px-1 text-xs text-muted hover:text-ink md:my-0 md:min-h-0 md:px-0"
          >
            <span className="link-quiet">Xem sổ chi</span>
          </Link>
        }
      />
      {rows.length === 0 ? (
        <Empty
          title="Chưa có khoản chi nào"
          hint="Bấm nút + để dán danh sách mua hàng và lưu cả đợt một lần."
        />
      ) : (
        <div className="px-4 pb-1 md:px-5">
          <Table caption="Tám khoản chi gần đây nhất">
            <THead>
              <Th num alignLeft hideBelow="sm" width="7rem">
                Ngày
              </Th>
              <Th>Nội dung</Th>
              <Th num width="11rem">
                Số tiền
              </Th>
            </THead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td num alignLeft hideBelow="sm" className="text-muted">
                    {formatDate(r.date)}
                  </Td>
                  <Td
                    head
                    className="pr-3"
                    meta={
                      <>
                        {/* Ngày chỉ thụt xuống đây ở màn hẹp, và chỉ khi
                            thật sự có ngày — rất nhiều dòng sổ chi lẻ
                            không ghi ngày, in ra "—·" chỉ tổ rác mắt. */}
                        {r.date ? (
                          <span className="sm:hidden">
                            <span className="num">{formatDate(r.date)}</span>
                            {" · "}
                          </span>
                        ) : null}
                        <span className="num">{r.itemCode}</span> {r.itemName}
                      </>
                    }
                  >
                    {r.description}
                  </Td>
                  <Td num>
                    <Money
                      value={r.amount}
                      state={
                        r.isEstimate ? "estimate" : r.status === "UNPAID" ? "unpaid" : "settled"
                      }
                    />
                    {r.amount === null ? (
                      <span className="mt-0.5 block text-xs font-medium text-warning">
                        Chưa có giá
                      </span>
                    ) : r.status === "UNPAID" ? (
                      <span className="mt-0.5 block text-xs font-medium text-warning">
                        Chưa trả
                      </span>
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </Card>
  );
}
