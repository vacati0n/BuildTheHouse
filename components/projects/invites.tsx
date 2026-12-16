"use client";

import { useEffect, useState } from "react";
import { useAction } from "@/components/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Hint, Input, Label, Select } from "@/components/ui/field";
import { createInviteAction, revokeInviteAction } from "@/lib/actions/projects";

export interface InviteView {
  id: string;
  label: string;
  role: string;
  taoLuc: string;
  hanDen: string;
  /** null = còn dùng được. */
  trangThai: "het-han" | "da-dung" | "da-thu-hoi" | null;
}

const TRANG_THAI: Record<string, { chu: string; tone: "neutral" | "warning" | "accent" }> = {
  "het-han": { chu: "Hết hạn", tone: "neutral" },
  "da-dung": { chu: "Đã dùng", tone: "neutral" },
  "da-thu-hoi": { chu: "Đã thu hồi", tone: "neutral" },
};

/**
 * Tạo và quản link mời.
 *
 * Chỗ khó của màn này: **link chỉ hiện ra ĐÚNG MỘT LẦN**, ngay sau khi tạo.
 * Database chỉ giữ SHA-256 của token nên không có đường nào lấy lại — đó là
 * cố ý (xem `lib/invites.ts`), nhưng người dùng không đọc mã nguồn, nên màn
 * hình phải nói trước và nói to, chứ không để họ đóng hộp rồi mới phát hiện.
 *
 * Nên khối link mới tạo: nằm ngay trên cùng, có nút chép, có cả ô chữ để chép
 * tay nếu nút chép không chạy (trình duyệt chặn clipboard khi không phải
 * HTTPS — và app này chạy `http://localhost` suốt), và một dòng cảnh báo rằng
 * đóng đi là mất.
 */
export function Invites({ invites }: { invites: InviteView[] }) {
  const { pending, error, run } = useAction();
  const [role, setRole] = useState<"OWNER" | "VIEWER">("VIEWER");
  const [label, setLabel] = useState("");
  const [days, setDays] = useState("7");
  const [origin, setOrigin] = useState("");
  const [linkMoi, setLinkMoi] = useState<string | null>(null);
  const [daChep, setDaChep] = useState(false);

  // `location` chỉ có ở trình duyệt; đọc sau khi render để không lệch hydration.
  useEffect(() => setOrigin(window.location.origin), []);

  async function chep(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setDaChep(true);
      setTimeout(() => setDaChep(false), 2000);
    } catch {
      setDaChep(false);
    }
  }

  return (
    <div className="space-y-5">
      {linkMoi ? (
        <div className="rounded-[var(--radius-card)] border border-accent bg-accent-soft p-3 md:p-4">
          <p className="text-sm font-medium text-ink">Link mời đã tạo — chép ngay bây giờ</p>
          <p className="mt-1 text-xs text-muted">
            Đây là lần duy nhất link này hiện ra. Rời trang là không xem lại được, phải thu hồi và
            tạo cái khác.
          </p>
          <input
            readOnly
            value={linkMoi}
            aria-label="Link mời vừa tạo"
            onFocus={(e) => e.currentTarget.select()}
            className="mt-3 h-11 w-full rounded-[var(--radius-field)] border border-border bg-surface px-3 text-base text-ink md:h-10 md:text-sm"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void chep(linkMoi)}>
              {daChep ? "Đã chép" : "Chép link"}
            </Button>
            <Button variant="ghost" onClick={() => setLinkMoi(null)}>
              Đã gửi xong, ẩn đi
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="iv-role">Quyền sẽ cấp</Label>
          <Select
            id="iv-role"
            value={role}
            onChange={(e) => setRole(e.target.value === "OWNER" ? "OWNER" : "VIEWER")}
          >
            <option value="VIEWER">Chỉ xem — không sửa được gì</option>
            <option value="OWNER">Chủ nhà — sửa được sổ</option>
          </Select>
          {role === "OWNER" ? (
            <Hint>
              Người này sẽ sửa được mọi khoản chi, và mời được người khác. Chỉ gửi cho người trong
              nhà.
            </Hint>
          ) : null}
        </div>

        <div>
          <Label htmlFor="iv-days">Hạn dùng</Label>
          <Select id="iv-days" value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="1">1 ngày</option>
            <option value="3">3 ngày</option>
            <option value="7">7 ngày</option>
            <option value="30">30 ngày</option>
          </Select>
          <Hint>Hết hạn là link tự chết, khỏi phải nhớ thu hồi.</Hint>
        </div>

        <div className="sm:col-span-2">
          <Label htmlFor="iv-label">Ghi chú (để nhớ đã gửi cho ai)</Label>
          <Input
            id="iv-label"
            value={label}
            placeholder="vd. Gửi anh Tuấn thầu chính"
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <Button
        variant="primary"
        disabled={pending}
        onClick={() =>
          void run(
            () => createInviteAction({ role, label, days: Number(days) }),
            (data) => {
              if (!data) return;
              const base = origin || window.location.origin;
              setLinkMoi(`${base}/invite/${data.token}`);
              setLabel("");
            },
          )
        }
      >
        {pending ? "Đang tạo…" : "Tạo link mời"}
      </Button>

      <div>
        <h3 className="label-tech mb-2">Link đã tạo</h3>
        {invites.length === 0 ? (
          <Empty
            title="Chưa có link mời nào"
            hint="Tạo một link rồi gửi qua Zalo. Mỗi link dùng được một lần."
          />
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {invites.map((iv) => {
              const tt = iv.trangThai ? TRANG_THAI[iv.trangThai]! : null;
              return (
                <li key={iv.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {iv.label || "Link mời không ghi chú"}
                      {tt ? <Badge tone={tt.tone}>{tt.chu}</Badge> : <Badge tone="accent">Còn dùng được</Badge>}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      Quyền {iv.role === "OWNER" ? "chủ nhà" : "chỉ xem"} · tạo {iv.taoLuc} · hạn
                      đến {iv.hanDen}
                    </p>
                    {/* Link KHÔNG hiện lại ở đây: database chỉ giữ hash. */}
                  </div>
                  {iv.trangThai === null ? (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={pending}
                      onClick={() => void run(() => revokeInviteAction(iv.id))}
                    >
                      Thu hồi
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
