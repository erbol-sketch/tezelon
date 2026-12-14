import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";
import { categoryIcon, tintFor } from "@/lib/categoryStyle";
import type { AdType } from "@/types/domain";
import { AdImage } from "./AdImage";

export interface PosterAd {
  title: string;
  type: AdType;
  imageUrl?: string;
  category?: { slug?: string; icon?: string } | null;
}

/**
 * Превью объявления. Есть изображение (photo / graffiti, Cloudinary) — показываем его целиком;
 * если его нет или оно не загрузилось — «листовка на стене» (virtual_paper) или заглушка.
 * Корневой элемент всегда relative: className задаёт размеры, но не position (absolute здесь не сработает).
 */
export function AdPoster({ ad, className, large = false, priority = false }: { ad: PosterAd; className?: string; large?: boolean; priority?: boolean }) {
  const placeholder = <PosterPlaceholder ad={ad} className={className} large={large} />;
  if (!ad.imageUrl) return placeholder;

  return (
    <AdImage
      src={ad.imageUrl}
      alt={ad.title}
      preload={priority}
      sizes={large ? "(min-width: 1024px) 66vw, 100vw" : "(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"}
      className={className}
      fallback={placeholder}
    />
  );
}

function PosterPlaceholder({ ad, className, large }: { ad: PosterAd; className?: string; large: boolean }) {
  const slug = ad.category?.slug ?? "other";
  const tint = tintFor(slug);
  const icon = categoryIcon(ad.category?.icon);

  if (ad.type === "graffiti") {
    return (
      <div className={cn("relative overflow-hidden bg-night", className)}>
        <div className="absolute -left-6 top-4 h-24 w-40 rotate-[-12deg] rounded-full bg-signal-400/90 blur-[2px]" />
        <div className="absolute -right-4 bottom-2 h-20 w-32 rotate-[18deg] rounded-full bg-brand-500/90 blur-[2px]" />
        <div className="absolute inset-0 grid place-items-center p-4">
          <span className={cn("text-center font-extrabold uppercase italic leading-none text-white drop-shadow", large ? "text-4xl" : "text-xl")}>
            {ad.title.split(" ").slice(0, 2).join(" ")}
          </span>
        </div>
      </div>
    );
  }

  if (ad.type === "photo") {
    return (
      <div className={cn("relative grid place-items-center", tint.surface, className)}>
        <Icon name="image" size={large ? 64 : 40} strokeWidth={1.5} className={cn("opacity-60", tint.accent)} />
      </div>
    );
  }

  // virtual_paper — листовка на текстурной поверхности
  return (
    <div className={cn("relative grid place-items-center bg-[radial-gradient(var(--color-ink-300)_1px,transparent_1px)] [background-size:10px_10px]", tint.surface, className)}>
      <div className={cn("theme-light w-3/5 -rotate-2 rounded-sm bg-surface p-3 shadow-lift", large && "p-6")}>
        <Icon name={icon} size={large ? 28 : 18} className={tint.accent} />
        <p className={cn("mt-2 line-clamp-2 break-words font-extrabold leading-tight text-ink-900", large ? "text-xl" : "text-xs")}>{ad.title}</p>
        <div className="mt-2 space-y-1">
          <div className="h-1 w-full rounded bg-ink-200" />
          <div className="h-1 w-4/5 rounded bg-ink-200" />
        </div>
        <div className="mt-2 flex gap-0.5">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-3 flex-1 border-l border-dashed border-ink-300" />
          ))}
        </div>
      </div>
    </div>
  );
}
