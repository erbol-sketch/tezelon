import { Badge } from "@/components/ui/Badge";
import type { Advertisement } from "@/types/domain";

const LABELS: Record<Advertisement["status"], { text: string; tone: "neutral" | "brand" | "success" | "signal" }> = {
  pending: { text: "На модерации", tone: "signal" },
  active: { text: "Опубликовано", tone: "success" },
  rejected: { text: "Отклонено", tone: "neutral" },
  expired: { text: "Срок истёк", tone: "neutral" },
  deleted: { text: "Удалено", tone: "neutral" },
};

export function StatusBadge({ status }: { status: Advertisement["status"] }) {
  const s = LABELS[status];
  return <Badge tone={s.tone}>{s.text}</Badge>;
}
