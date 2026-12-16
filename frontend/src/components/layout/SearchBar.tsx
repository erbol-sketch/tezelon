"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, type FormEvent } from "react";
import { CategorySelect } from "@/components/search/CategorySelect";
import { Icon } from "@/components/ui/Icon";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";
import { getCategories } from "@/services/categories.service";

/**
 * Поиск объявлений в шапке: запрос + категория в одном поле, переход на /map?q=&category=.
 * Без JavaScript работает как обычная GET-форма. Выбор категории сразу обновляет результаты.
 */
function SearchBarView({ q = "", category = "", className }: { q?: string; category?: string; className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const categories = useApiQuery("categories", getCategories);

  const go = (form: HTMLFormElement) => {
    const data = new FormData(form);
    const params = new URLSearchParams();
    for (const key of ["q", "category"]) {
      const v = String(data.get(key) ?? "").trim();
      if (v) params.set(key, v);
    }
    const qs = params.toString();
    router.push(qs ? `/map?${qs}` : "/map");
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    go(e.currentTarget);
  };

  return (
    <form
      ref={formRef}
      action="/map"
      role="search"
      data-header-search
      onSubmit={onSubmit}
      className={cn("flex h-11 w-full overflow-hidden rounded-control bg-surface ring-1 ring-ink-300 focus-within:ring-2 focus-within:ring-brand-500", className)}
    >
      <label htmlFor="q" className="sr-only">{t("search.ads")}</label>
      <span className="flex items-center pl-3 text-ink-400"><Icon name="search" size={18} /></span>
      <input
        id="q"
        name="q"
        defaultValue={q}
        placeholder={t("search.placeholder")}
        className="min-w-0 flex-1 bg-transparent px-3 text-sm text-ink-900 placeholder:text-ink-400 focus:outline-none"
      />
      <CategorySelect
        name="category"
        defaultValue={category}
        categories={categories.data}
        onChange={() => formRef.current && go(formRef.current)}
      />
      <button type="submit" aria-label={t("common.find")} className="flex items-center bg-brand-600 px-3.5 text-sm font-bold text-white transition-colors hover:bg-brand-hover sm:px-6">
        <Icon name="search" size={18} className="sm:hidden" />
        <span className="hidden sm:inline">{t("common.find")}</span>
      </button>
    </form>
  );
}

function SearchBarWithParams({ className }: { className?: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  // На /map свой поиск и выбор категории в панели карты — второй такой же в шапке не показываем
  if (pathname === "/map") return null;
  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  return <SearchBarView key={`${q}|${category}`} q={q} category={category} className={className} />;
}

/** Путь и параметры — динамические данные (Next 16, Cache Components): до их получения — пустое поле. */
export function SearchBar({ className }: { className?: string }) {
  return (
    <Suspense fallback={<SearchBarView className={className} />}>
      <SearchBarWithParams className={className} />
    </Suspense>
  );
}
