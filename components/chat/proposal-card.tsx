"use client";

import { Button } from "@/components/ui/button";
import type { ChatProposal } from "@/lib/chat/types";

/**
 * Thẻ đề nghị sửa sổ — bản tối thiểu, đủ để duyệt được.
 *
 * Khác thẻ khoản chi ở một điểm: không sửa tại chỗ. Trợ lý đã trỏ vào đúng một
 * khoản và nói rõ nó định đổi gì, nên việc của người dùng chỉ là "đúng rồi" hay
 * "thôi". Muốn sửa khác đi thì nhắn lại một câu, rẻ hơn là dựng cả một form.
 *
 * Luôn hiện "trước → sau" từng dòng. Đây là chỗ người dùng bắt được lỗi của
 * trợ lý — thấy số cũ mới biết số mới có hợp lý không.
 */
export function ProposalCard({
  proposal,
  onApprove,
  onDismiss,
  disabled,
}: {
  proposal: ChatProposal;
  onApprove: () => void;
  onDismiss: () => void;
  disabled?: boolean;
}) {
  return (
    <article className="rounded-2xl border border-border bg-surface-2 p-3.5">
      <h3 className="text-sm font-medium">{proposal.title}</h3>
      <p className="mt-0.5 text-sm text-muted">{proposal.summary}</p>

      <dl className="mt-3 space-y-1.5">
        {proposal.changes.map((c) => (
          <div key={c.label} className="text-sm">
            <dt className="text-xs text-muted">{c.label}</dt>
            <dd className="num">
              <span className="text-muted line-through">{c.before}</span>
              <span className="mx-1.5 text-muted">→</span>
              <span>{c.after}</span>
            </dd>
          </div>
        ))}
      </dl>

      {proposal.warnings.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {proposal.warnings.map((w) => (
            <li key={w} className="text-xs text-warning">
              {w}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDismiss} disabled={disabled}>
          Thôi
        </Button>
        <Button variant="primary" onClick={onApprove} disabled={disabled}>
          Duyệt
        </Button>
      </div>
    </article>
  );
}
