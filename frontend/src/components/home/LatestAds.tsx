import { AdCard } from "@/components/ads/AdCard";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { T } from "@/i18n";
import { plainError } from "@/lib/api/errors";
import { listAdvertisements } from "@/services/advertisements.service";

/** Серверный компонент: свежие объявления из GET /advertisements. */
export async function LatestAds() {
  const outcome = await listAdvertisements({ sort: "newest", limit: 24 }, { cache: "no-store" }).then(
    (result) => ({ result, error: null }),
    (error: unknown) => ({ result: null, error }),
  );
  if (!outcome.result) return <ErrorState error={plainError(outcome.error)} />;
  const { result } = outcome;

  if (result.items.length === 0) {
    return (
      <EmptyState
        icon="paper"
        title={<T k="home.emptyTitle" />}
        text={<T k="home.emptyText" />}
        action={<ButtonLink href="/publish"><T k="common.postAd" /></ButtonLink>}
      />
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
      {result.items.map((ad, i) => (
        <li key={ad._id} className="flex">
          <AdCard ad={ad} priority={i < 4} />
        </li>
      ))}
    </ul>
  );
}
