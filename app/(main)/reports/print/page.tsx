import Link from "next/link";
import { loadSnapshot } from "@/lib/data";
import { buildIndex } from "@/lib/finance/index-snapshot";
import { computeSummary } from "@/lib/finance/summary";
import { allContractStats } from "@/lib/finance/contracts";
import { formatDate, formatPct, formatVnd } from "@/lib/format";
import { PrintButton } from "@/components/reports/print-button";

export const metadata = { title: "Tình hình tài chính — bản in" };
export const dynamic = "force-dynamic";

/** Mục 6.7 — bản PDF một trang cho người nhà xem. In bằng trình duyệt. */
export default async function PrintPage() {
  const snap = await loadSnapshot();
  const idx = buildIndex(snap);
  const s = computeSummary(snap);
  const contracts = allContractStats(idx);
  const over = s.groups.flatMap((g) => g.items).filter((i) => i.status === "OVER");

  return (
    <div className="print-sheet mx-auto max-w-[760px]">
      <div className="no-print mb-6 flex items-center justify-between gap-3">
        <Link href="/reports" className="link-quiet text-sm hover:text-ink">
          ← Báo cáo &amp; dữ liệu
        </Link>
        <PrintButton />
      </div>

      <header className="border-b border-border pb-4">
        <h1 className="text-xl font-semibold">Tình hình tài chính</h1>
        <p className="mt-1 text-sm text-muted">
          {snap.project.name} · số liệu tới ngày {formatDate(new Date())}
        </p>
      </header>

      <section className="mt-5 grid grid-cols-3 gap-4">
        <Big label="Ngân sách" value={formatVnd(s.budget)} />
        <Big label="Đã chi" value={formatVnd(s.spent)} sub={`${formatPct(s.spentPct)} ngân sách`} />
        <Big
          label="Dự báo khi hoàn thiện"
          value={formatVnd(s.forecastDoneMid)}
          sub={`tiết kiệm: ${formatVnd(s.forecastDoneSaving)}`}
        />
      </section>

      <section className="mt-5">
        <h2 className="mb-2 text-sm font-semibold">Dự báo được ghép từ</h2>
        <table className="w-full text-sm">
          <tbody>
            <Line label="Đã chi" value={s.spent} />
            <Line label="Công nợ (đã lấy hàng, chưa trả)" value={s.debt} />
            <Line label="Còn phải trả theo hợp đồng / dự toán" value={s.committedRemain} />
            <Line label="Dự báo tổng chi" value={s.forecastNow} strong />
            <Line
              label={`Kế hoạch mua còn lại (đã cộng ${s.plan.contingencyPct}% dự phòng)`}
              value={s.planRemainMid}
            />
            <Line label="Dự báo khi hoàn thiện — tầm trung" value={s.forecastDoneMid} strong />
            <Line label="Dự báo khi hoàn thiện — tiết kiệm" value={s.forecastDoneSaving} strong />
          </tbody>
        </table>
      </section>

      <section className="mt-5">
        <h2 className="mb-2 text-sm font-semibold">So với ngân sách</h2>
        <Gap label="Theo dự báo tổng chi" value={s.gapNow} />
        <Gap label="Khi hoàn thiện — tầm trung" value={s.gapDoneMid} />
        <Gap label="Khi hoàn thiện — tiết kiệm" value={s.gapDoneSaving} />
      </section>

      {contracts.length > 0 ? (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-semibold">Hợp đồng</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="py-1 font-medium">Nhà thầu</th>
                <th className="py-1 text-right font-medium">Giá trị</th>
                <th className="py-1 text-right font-medium">Đã trả</th>
                <th className="py-1 text-right font-medium">Còn lại</th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => (
                <tr key={c.contract.id} className="border-b border-border/60">
                  <td className="py-1.5">
                    {c.contract.title}
                    {c.contract.status === "TERMINATED_DEFAULT" ? (
                      <span className="ml-2 text-xs text-danger">
                        Vỡ hợp đồng — thất thoát {formatVnd(c.loss)}
                      </span>
                    ) : null}
                  </td>
                  <td className="num py-1.5 text-right">{formatVnd(c.total)}</td>
                  <td className="num py-1.5 text-right">{formatVnd(c.paid)}</td>
                  <td className="num py-1.5 text-right">{formatVnd(c.remaining)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="mt-5 grid grid-cols-2 gap-6 text-sm">
        <div>
          <h2 className="mb-2 text-sm font-semibold">Cần chú ý</h2>
          <ul className="space-y-1 text-muted">
            {s.gapDoneMid < 0n ? (
              <li>
                Vượt ngân sách <span className="num text-danger">{formatVnd(-s.gapDoneMid)}</span>{" "}
                nếu mua theo mức tầm trung.
              </li>
            ) : null}
            {s.pendingPriceCount > 0 ? (
              <li>
                {s.pendingPriceCount} khoản đã lấy hàng nhưng chưa có giá — chưa nằm trong con số
                nào ở trên.
              </li>
            ) : null}
            {over.length > 0 ? (
              <li>
                {over.length} hạng mục vượt dự toán: {over.map((i) => i.item.name).join(", ")}.
              </li>
            ) : null}
            {s.loss > 0n ? (
              <li>
                Thất thoát <span className="num text-danger">{formatVnd(s.loss)}</span> do nhà
                thầu vỡ hợp đồng
                {s.recovered > 0n ? ` (đã thu hồi ${formatVnd(s.recovered)})` : ""}.
              </li>
            ) : null}
            {s.gapDoneMid >= 0n && s.pendingPriceCount === 0 && over.length === 0 && s.loss === 0n ? (
              <li>Không có gì bất thường.</li>
            ) : null}
          </ul>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-semibold">Nếu chọn mức tiết kiệm</h2>
          <p className="text-muted">
            Mua theo giá tiết kiệm cho phần còn lại thì đỡ được{" "}
            <span className="num text-ink">
              {formatVnd(s.planRemainMid - s.planRemainSaving)}
            </span>
            , dự báo xuống còn{" "}
            <span className="num text-ink">{formatVnd(s.forecastDoneSaving)}</span>.
          </p>
        </div>
      </section>

      <footer className="mt-6 border-t border-border pt-3 text-xs text-muted">
        Số liệu tính lại trực tiếp từ sổ chi tại thời điểm in. Khoản chưa có giá không được cộng
        vào bất kỳ tổng nào.
      </footer>
    </div>
  );
}

function Big({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1 text-lg font-semibold">{value}</p>
      {sub ? <p className="num mt-0.5 text-xs text-muted">{sub}</p> : null}
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: bigint; strong?: boolean }) {
  return (
    <tr className="border-b border-border/60">
      <td className={`py-1.5 ${strong ? "font-medium" : ""}`}>{label}</td>
      <td className={`num py-1.5 text-right ${strong ? "font-semibold" : ""}`}>
        {formatVnd(value)}
      </td>
    </tr>
  );
}

function Gap({ label, value }: { label: string; value: bigint }) {
  const over = value < 0n;
  return (
    <p className="flex items-baseline justify-between gap-4 border-b border-border/60 py-1.5 text-sm">
      <span>{label}</span>
      <span className={`num font-medium ${over ? "text-danger" : "text-accent"}`}>
        {over ? `Vượt ${formatVnd(-value)}` : `Dư ${formatVnd(value)}`}
      </span>
    </p>
  );
}
