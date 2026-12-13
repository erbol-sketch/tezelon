"use client";

import { AdCard } from "@/components/ads/AdCard";
import { ButtonLink } from "@/components/ui/Button";
import { CardGridSkeleton, EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useFavorites } from "@/hooks/useFavorites";
import { ApiError } from "@/lib/api/client";
import { getAdvertisement } from "@/services/advertisements.service";
import type { Advertisement } from "@/types/domain";

/**
 * Избранное: id хранятся в этом браузере (в backend нет endpoint для избранного),
 * сами объявления загружаются из GET /advertisements/:id. Снятые с публикации (404) скрываются.
 */
export function FavoritesList() {
  const { ids, toggle } = useFavorites();
  const key = ids.length ? `fav:${[...ids].sort().join(",")}` : null;
  const { data, error, loading, reload } = useApiQuery(key, async () => {
    const results = await Promise.allSettled(ids.map((id) => getAdvertisement(id)));
    const items: Advertisement[] = [];
    const gone: string[] = [];
    results.forEach((r, i) => {
      if (r.status === "fulfilled") items.push(r.value);
      else if (r.reason instanceof ApiError && r.reason.status === 404) gone.push(ids[i]);
      else throw r.reason;
    });
    return { items, gone };
  });

  if (ids.length === 0) {
    return (
      <EmptyState
        icon="heart"
        title="Здесь пока пусто"
        text="Нажмите на сердечко на карточке объявления, чтобы сохранить его в избранное."
        action={<ButtonLink href="/">Смотреть объявления</ButtonLink>}
      />
    );
  }
  if (loading) return <CardGridSkeleton count={Math.min(ids.length, 8)} />;
  if (error != null) return <ErrorState error={error} onRetry={reload} />;

  return (
    <>
      {data && data.gone.length > 0 && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-ink-500">
          {data.gone.length === 1 ? "Одно объявление больше недоступно" : `Недоступно объявлений: ${data.gone.length}`} — срок показа закончился или его сняли.
          <button type="button" onClick={() => data.gone.forEach(toggle)} className="font-semibold text-brand-700 hover:underline">
            Убрать из избранного
          </button>
        </p>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {data?.items.map((ad) => (
          <li key={ad._id} className="flex">
            <AdCard ad={ad} />
          </li>
        ))}
      </ul>
    </>
  );
}
