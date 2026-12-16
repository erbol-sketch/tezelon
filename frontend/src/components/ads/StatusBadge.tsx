"use client";

import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/i18n";
import type { Advertisement } from "@/types/domain";

const TONE = { pending: "signal", active: "success", rejected: "neutral", expired: "neutral", deleted: "neutral" } as const;

export function StatusBadge({ status }: { status: Advertisement["status"] }) {
  const { t } = useI18n();
  return <Badge tone={TONE[status]}>{t(`adStatus.${status}`)}</Badge>;
}
