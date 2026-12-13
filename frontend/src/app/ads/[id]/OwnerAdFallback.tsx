"use client";

import { AdDetailView } from "@/components/ads/AdDetailView";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuth } from "@/hooks/useAuth";
import { getAdvertisement } from "@/services/advertisements.service";

/**
 * Публично объявления нет (на модерации, отклонено, истекло или не существует).
 * Если пользователь вошёл, повторяем запрос с токеном: автор и администратор видят его в любом статусе.
 */
export function OwnerAdFallback({ id }: { id: string }) {
  const { status, user } = useAuth();
  const { data, loading } = useApiQuery(status === "authenticated" ? `ad:${id}:${user?._id}` : null, () => getAdvertisement(id));

  if (status === "loading" || loading) return <div className="h-96 animate-pulse rounded-card bg-ink-100" aria-busy="true" />;
  if (data) return <AdDetailView ad={data} />;
  return (
    <EmptyState
      icon="pin"
      title="Объявление не найдено"
      text="Возможно, его уже сняли с поверхности или срок показа закончился."
      action={<ButtonLink href="/">К объявлениям</ButtonLink>}
    />
  );
}
