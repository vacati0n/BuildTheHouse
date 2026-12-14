import type { Summary } from "./summary";

/** Mục 6.1.6 — khối "Cần chú ý" trên dashboard. */

export type AlertLevel = "danger" | "warning" | "info";

export interface Alert {
  id: string;
  level: AlertLevel;
  title: string;
  detail: string;
  href: string;
}

export function buildAlerts(s: Summary): Alert[] {
  const out: Alert[] = [];
  const fmt = (v: bigint) => new Intl.NumberFormat("vi-VN").format(v) + " \u20AB";

  // Hợp đồng vỡ / thất thoát
  for (const c of s.contracts) {
    if (!c.terminated) continue;
    out.push({
      id: `contract-default-${c.contract.id}`,
      level: "danger",
      title: `Hợp đồng vỡ: ${c.contract.title}`,
      detail:
        c.recovered > 0n
          ? `Thất thoát ${fmt(c.loss)} (đã trả ${fmt(c.lossGross)}, thu hồi ${fmt(c.recovered)})`
          : `Thất thoát ${fmt(c.loss)} — ${c.vendorName}`,
      href: `/contracts/${c.contract.id}`,
    });
  }

  // Mục vượt dự toán
  for (const g of s.groups) {
    for (const i of g.items) {
      if (i.status !== "OVER" || i.planned === null) continue;
      out.push({
        id: `item-over-${i.item.id}`,
        level: "danger",
        title: `Vượt dự toán: ${i.item.code} ${i.item.name}`,
        detail: `Đã chi ${fmt(i.totals.paid)} / dự toán ${fmt(i.planned)} — vượt ${fmt(i.totals.paid - i.planned)}`,
        href: `/categories/${encodeURIComponent(i.item.code)}`,
      });
    }
  }

  // Nhóm vượt / sắp hết
  for (const g of s.groups) {
    if (g.status === "OVER" && g.planned !== null) {
      out.push({
        id: `group-over-${g.group.id}`,
        level: "danger",
        title: `Nhóm vượt dự toán: ${g.group.code}. ${g.group.name}`,
        detail: `Đã chi ${fmt(g.totals.paid)} / dự toán ${fmt(g.planned)}`,
        href: `/categories#g-${g.group.code}`,
      });
    } else if (g.status === "NEAR_LIMIT") {
      out.push({
        id: `group-near-${g.group.id}`,
        level: "warning",
        title: `Sắp hết dự toán: ${g.group.code}. ${g.group.name}`,
        detail: `Đã dùng ${((g.pct ?? 0) * 100).toFixed(1).replace(".", ",")}% dự toán nhóm`,
        href: `/categories#g-${g.group.code}`,
      });
    }
  }

  // Mốc trả dư
  for (const c of s.contracts) {
    for (const m of c.overpaid) {
      out.push({
        id: `overpaid-${m.milestone.id}`,
        level: "warning",
        title: `Trả dư ${fmt(m.variance)}`,
        detail: `${c.contract.title} — ${m.milestone.name}: đã trả ${fmt(m.paid)} so với kế hoạch ${fmt(m.planned)}`,
        href: `/contracts/${c.contract.id}`,
      });
    }
  }

  // Khoản chưa có giá
  if (s.pendingPriceCount > 0) {
    out.push({
      id: "pending-price",
      level: "warning",
      title: `${s.pendingPriceCount} khoản chưa có giá`,
      detail: "Đã lấy hàng nhưng chưa biết số tiền — chưa được cộng vào bất kỳ tổng nào",
      href: "/expenses?status=NO_PRICE",
    });
  }

  // Vượt ngân sách
  if (s.gapDoneMid < 0n) {
    out.push({
      id: "over-budget",
      level: "danger",
      title: `Dự báo vượt ngân sách ${fmt(-s.gapDoneMid)}`,
      detail: `Dự báo khi hoàn thiện ${fmt(s.forecastDoneMid)} so với ngân sách ${fmt(s.budget)}`,
      href: "/plan",
    });
  }

  const rank: Record<AlertLevel, number> = { danger: 0, warning: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
