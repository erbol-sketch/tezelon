"use client";

import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";
import { Icon } from "./Icon";

/** Navigation API: canGoBack учитывает только историю этого сайта. Есть не во всех браузерах. */
type WindowWithNavigation = Window & { navigation?: { canGoBack: boolean } };

/** «Назад»: предыдущая страница приложения, а если её нет (открыли по прямой ссылке) — fallbackHref. */
export function BackButton({ fallbackHref = "/", className }: { fallbackHref?: string; className?: string }) {
  const { t } = useI18n();
  const router = useRouter();

  const goBack = () => {
    const canGoBack = (window as WindowWithNavigation).navigation?.canGoBack ?? window.history.length > 1;
    if (canGoBack) router.back();
    else router.push(fallbackHref);
  };

  return (
    <button type="button" onClick={goBack} className={cn("inline-flex items-center gap-1 font-semibold text-ink-900 hover:text-brand-700", className)}>
      <Icon name="chevronLeft" size={20} /> {t("common.back")}
    </button>
  );
}
