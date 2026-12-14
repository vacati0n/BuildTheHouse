import Link from "next/link";
import { getSession } from "@/lib/auth";
import { loadSummary } from "@/lib/data";
import { formatVnd } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { OwnerOnly } from "@/components/read-only";
import { ExcelImport } from "@/components/reports/excel-import";

export const metadata = { title: "Báo cáo & dữ liệu — Quản lý chi phí xây nhà" };
export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const [s, session] = await Promise.all([loadSummary(), getSession()]);
  const isOwner = session?.role === "owner";

  return (
    <>
      <PageHeader
        title="Báo cáo & dữ liệu"
        subtitle="Xuất ra Excel hoặc PDF để gửi cho người nhà, và nhập lại từ file Excel cũ."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardBody>
            <h2 className="text-base font-semibold">Xuất Excel</h2>
            <p className="mt-1 text-sm text-muted">
              Giữ đúng 4 tab như file cũ: Tổng quan · Chi tiết · Sổ chi lẻ · Kế hoạch mua. Mọi
              số tổng đã tính sẵn, người nhận không phải mở công thức ra xem.
            </p>
            <a
              href="/api/export/excel"
              className="mt-4 inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink hover:opacity-90"
            >
              Tải file .xlsx
            </a>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h2 className="text-base font-semibold">Xuất PDF một trang</h2>
            <p className="mt-1 text-sm text-muted">
              Bản “Tình hình tài chính” gọn một trang để in hoặc gửi cho người nhà xem.
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted">Đã chi</dt>
                <dd className="num font-medium">{formatVnd(s.spent)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Dự báo khi hoàn thiện</dt>
                <dd className="num font-medium">{formatVnd(s.forecastDoneMid)}</dd>
              </div>
            </dl>
            <Link
              href="/reports/print"
              className="mt-4 inline-flex h-10 items-center rounded-lg border border-border px-4 text-sm font-medium hover:bg-surface-2"
            >
              Mở bản in
            </Link>
          </CardBody>
        </Card>

        <OwnerOnly>
          <Card className="lg:col-span-2">
            <CardBody>
              <h2 className="text-base font-semibold">Nhập từ file Excel</h2>
              <p className="mt-1 text-sm text-muted">
                Đọc 3 tab Chi tiết · Sổ chi lẻ · Kế hoạch mua. Luôn xem trước và báo lỗi từng
                dòng trước khi ghi; chỉ thêm và cập nhật, không xoá dữ liệu đang có.
              </p>
              <div className="mt-4">
                <ExcelImport />
              </div>
            </CardBody>
          </Card>
        </OwnerOnly>
      </div>

      {isOwner ? (
        <p className="mt-6 text-sm text-muted">
          Sao lưu toàn bộ dữ liệu và quản lý link chia sẻ nằm ở{" "}
          <Link href="/settings" className="link-quiet hover:text-ink">
            Cài đặt
          </Link>
          .
        </p>
      ) : null}
    </>
  );
}
