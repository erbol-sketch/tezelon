"use client";

import { Icon } from "@/components/ui/Icon";
import { useFavorites } from "@/hooks/useFavorites";
import { cn } from "@/lib/cn";

/** Кнопка «В избранное». Располагается поверх карточки (соседний элемент, а не внутри ссылки). */
export function FavoriteButton({ adId, className }: { adId: string; className?: string }) {
  const { isFavorite, toggle } = useFavorites();
  const active = isFavorite(adId);
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={active ? "Убрать из избранного" : "Добавить в избранное"}
      onClick={() => toggle(adId)}
      className={cn(
        "grid h-9 w-9 place-items-center rounded-full bg-surface/95 shadow-card transition hover:scale-105",
        active ? "text-danger-600" : "text-ink-500 hover:text-ink-900",
        className,
      )}
    >
      <Icon name="heart" size={18} className={active ? "fill-current" : undefined} />
    </button>
  );
}
