import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";

/** Поиск объявлений: обычная GET-форма на /map, работает без JavaScript. */
export function SearchBar({ defaultValue, className }: { defaultValue?: string; className?: string }) {
  return (
    <form action="/map" role="search" className={cn("flex h-11 w-full overflow-hidden rounded-control bg-white ring-1 ring-ink-300 focus-within:ring-2 focus-within:ring-brand-500", className)}>
      <label htmlFor="q" className="sr-only">Поиск объявлений</label>
      <span className="flex items-center pl-3 text-ink-400"><Icon name="search" size={18} /></span>
      <input
        id="q"
        name="q"
        defaultValue={defaultValue}
        placeholder="Услуга, вакансия, адрес или остановка"
        className="min-w-0 flex-1 bg-transparent px-3 text-sm text-ink-900 placeholder:text-ink-400 focus:outline-none"
      />
      <button type="submit" className="bg-brand-600 px-4 text-sm font-bold text-white transition-colors hover:bg-brand-700 sm:px-6">
        Найти
      </button>
    </form>
  );
}
