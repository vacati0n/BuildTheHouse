import { Badge, type Tone } from "@/components/ui/badge";
import { GROUP_STATUS_LABEL, type GroupStatus } from "@/lib/finance/groups";
import { ITEM_STATUS_LABEL, type ItemStatus } from "@/lib/finance/items";

const ITEM_TONE: Record<ItemStatus, Tone> = {
  NO_BUDGET: "neutral",
  NOT_SPENT: "neutral",
  IN_PROGRESS: "accent",
  COMPLETE: "accent",
  OVER: "danger",
};

const GROUP_TONE: Record<GroupStatus, Tone> = {
  NO_BUDGET: "neutral",
  NOT_SPENT: "neutral",
  WITHIN: "accent",
  NEAR_LIMIT: "warning",
  OVER: "danger",
};

export function ItemStatusBadge({ status }: { status: ItemStatus }) {
  if (status === "NO_BUDGET") return null;
  return <Badge tone={ITEM_TONE[status]}>{ITEM_STATUS_LABEL[status]}</Badge>;
}

export function GroupStatusBadge({ status }: { status: GroupStatus }) {
  if (status === "NO_BUDGET") return null;
  return <Badge tone={GROUP_TONE[status]}>{GROUP_STATUS_LABEL[status]}</Badge>;
}
