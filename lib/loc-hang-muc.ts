import { matches } from "./text";
import type { ItemRef } from "./dto";

/**
 * Lọc danh sách hạng mục cho ô chọn.
 *
 * Lỗi 2026-12-31. Ô chọn hạng mục cắt danh sách bằng `items.slice(0, 60)` khi
 * chưa gõ gì. Sổ thật có **76 hạng mục**, nên mục thứ 61 trở đi KHÔNG BAO GIỜ
 * hiện ra: danh sách dừng ở 7.5 "Điều hòa", và 16 mục sau đó — trong đó có
 * 7.7 "Gỗ tự nhiên làm lại", đúng cái mục sinh ra để hứng tiền làm lại sau khi
 * thầu gỗ bỏ trốn — không có cách nào chọn được.
 *
 * Chủ nhà đã nhập 5 khoản thợ gỗ vào nhầm 7.2, rồi không sửa được, vì mục
 * đúng không nằm trong danh sách. Tiền làm lại cộng vào hợp đồng vỡ và làm
 * phình con số thất thoát.
 *
 * Cái sai không phải là có trần — danh sách vài nghìn dòng thì trình duyệt
 * đứng. Cái sai là **cắt im lặng**: màn hình trông y hệt một danh sách đầy
 * đủ. Nên ở đây trả về luôn số mục bị cắt, và ô chọn nói ra.
 */

/** Trần hiển thị. Rộng rãi so với mọi công trình nhà ở, nhưng vẫn có trần. */
export const TRAN_HIEN = 200;

export interface KetQuaLoc {
  hien: ItemRef[];
  /** Số mục khớp nhưng không hiện vì chạm trần. 0 = đang thấy hết. */
  biCat: number;
}

export function locHangMuc(items: ItemRef[], query: string): KetQuaLoc {
  const khop = query.trim()
    ? items.filter((i) => matches(`${i.code} ${i.name} ${i.groupName}`, query))
    : items;
  return { hien: khop.slice(0, TRAN_HIEN), biCat: Math.max(0, khop.length - TRAN_HIEN) };
}
