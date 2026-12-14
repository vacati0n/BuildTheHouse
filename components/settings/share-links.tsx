"use client";

import { useEffect, useState } from "react";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/field";
import { Empty } from "@/components/ui/empty";
import { createShareLink, revokeShareLink } from "@/lib/actions/settings";

export interface ShareLinkData {
  id: string;
  token: string;
  label: string;
  createdAt: string;
  revoked: boolean;
  lastSeen: string | null;
}

export function ShareLinks({ links }: { links: ShareLinkData[] }) {
  const { pending, error, run } = useAction();
  const [label, setLabel] = useState("");
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  // location chỉ có ở trình duyệt; đọc sau khi render để không lệch hydration.
  useEffect(() => setOrigin(window.location.origin), []);

  const url = (token: string) => `${origin}/share/${token}`;

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(url(token));
      setCopied(token);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <Label htmlFor="sl-label">Đặt tên link (để nhớ đã đưa cho ai)</Label>
          <Input
            id="sl-label"
            value={label}
            placeholder="vd. Gửi bố mẹ"
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>
        <Button
          variant="primary"
          disabled={pending}
          onClick={() => void run(() => createShareLink(label), () => setLabel(""))}
        >
          {pending ? "Đang tạo…" : "Tạo link mới"}
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      {links.length === 0 ? (
        <Empty title="Chưa có link nào" hint="Tạo một link để người nhà xem mà không sửa được." />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">
                  {l.label}
                  {l.revoked ? <Badge tone="neutral">Đã thu hồi</Badge> : <Badge tone="accent">Đang dùng</Badge>}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {origin ? url(l.token) : `/share/${l.token}`}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Tạo {l.createdAt}
                  {l.lastSeen ? ` · lần xem gần nhất ${l.lastSeen}` : " · chưa ai mở"}
                </p>
              </div>
              {!l.revoked ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void copy(l.token)}>
                    {copied === l.token ? "Đã chép" : "Chép link"}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={pending}
                    onClick={() => void run(() => revokeShareLink(l.id))}
                  >
                    Thu hồi
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
