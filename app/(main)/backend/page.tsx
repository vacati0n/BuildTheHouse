import { getSession } from "@/lib/auth";
import {
  tryBackendFetch,
  type BackendExpenseSummary,
  type BackendForecast,
  type BackendUnavailable,
} from "@/lib/backend";
import { formatVnd, formatNumber } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardBody } from "@/components/ui/card";

export const metadata = { title: "Backend .NET — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

const WHY: Record<BackendUnavailable["reason"], string> = {
  "chua-cau-hinh": "Chưa đặt BACKEND_URL trong .env, nên trang này chưa gọi đi đâu cả.",
  "khong-co-token":
    "Phiên hiện tại không có token Keycloak. Link chia sẻ chỉ xem không gọi được backend — " +
    "đăng nhập bằng tài khoản Keycloak để xem.",
  "het-phien": "Phiên Keycloak đã hết hạn và không làm mới được. Hãy đăng nhập lại.",
  "khong-ket-noi":
    "Không gọi được gateway. Kiểm tra backend đã chạy chưa: bash backend/run-dev.sh",
};

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardBody>
        <p className="text-xs text-muted">{label}</p>
        <p className="num mt-1 text-xl font-semibold">{value}</p>
        {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
      </CardBody>
    </Card>
  );
}

function Unavailable({ why }: { why: BackendUnavailable }) {
  return (
    <Card>
      <CardBody>
        <p className="text-sm">{WHY[why.reason]}</p>
        {why.reason === "khong-ket-noi" ? (
          <p className="mt-2 break-words text-xs text-muted">{why.detail}</p>
        ) : null}
      </CardBody>
    </Card>
  );
}

export default async function BackendPage() {
  const session = await getSession();
  const [summary, forecast] = await Promise.all([
    tryBackendFetch<BackendExpenseSummary>("/api/expenses/summary"),
    tryBackendFetch<BackendForecast>("/api/plan/forecast"),
  ]);

  return (
    <>
      <PageHeader
        title="Backend .NET"
        subtitle={
          session?.user ? (
            <>
              Gọi qua gateway bằng token của <strong>{session.user}</strong>
            </>
          ) : (
            "Số liệu đọc từ microservice .NET"
          )
        }
      />

      {/*
        Nói thẳng đây là nguồn dữ liệu KHÁC. Hai hệ đang giữ hai cơ sở dữ liệu
        riêng, nên số ở đây lệch với Tổng quan là chuyện bình thường — không
        phải lỗi. Trộn chung vào Tổng quan mới là chỗ nguy hiểm: người xem
        không biết con số nào đến từ đâu.
      */}
      <div className="card mb-5 border-l-4 border-l-warning p-4">
        <p className="text-sm">
          Trang này đọc từ <strong>database của backend .NET</strong>, không phải từ sổ chi
          của app. Hai bên là hai nguồn riêng nên số liệu khác nhau là đúng.
        </p>
      </div>

      <section className="mb-6">
        <h2 className="mb-3 text-sm font-semibold text-muted">Sổ chi (Expenses API)</h2>
        {summary.ok ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Figure label="Đã chi" value={formatVnd(summary.data.totalSpent)} />
            <Figure label="Còn nợ" value={formatVnd(summary.data.totalUnpaid)} />
            <Figure label="Thất thoát" value={formatVnd(summary.data.totalLoss)} />
            <Figure
              label="Số khoản chi"
              value={formatNumber(summary.data.expenseCount)}
              hint={
                summary.data.unknownPriceCount > 0
                  ? `${summary.data.unknownPriceCount} khoản chưa có giá`
                  : undefined
              }
            />
          </div>
        ) : (
          <Unavailable why={summary.why} />
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-muted">Kế hoạch mua (Planning API)</h2>
        {forecast.ok ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Figure label="Tổng kế hoạch" value={formatVnd(forecast.data.totalPlan)} />
            <Figure
              label="Còn phải mua"
              value={formatVnd(forecast.data.stillToBuy)}
              hint={`${formatNumber(forecast.data.lineCount - forecast.data.boughtCount)} dòng`}
            />
            <Figure
              label="Đã mua"
              value={formatVnd(forecast.data.alreadyPlannedAndBought)}
              hint={`${formatNumber(forecast.data.boughtCount)} dòng`}
            />
            <Figure
              label="Đang đề nghị"
              value={formatNumber(forecast.data.suggestedCount)}
              hint="khớp tự động, chờ xác nhận"
            />
          </div>
        ) : (
          <Unavailable why={forecast.why} />
        )}
      </section>
    </>
  );
}
