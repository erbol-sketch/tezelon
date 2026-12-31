/**
 * Заголовок страницы вместо шапки на телефоне и планшете (< lg): только название, всегда сверху экрана.
 * Закреплён через fixed + распорку той же высоты: sticky внутри <main> отпускал бы заголовок у подвала на коротких страницах.
 * Его наличие на странице скрывает обычную шапку (globals.css, body:has([data-page-title])) — без JS и мигания.
 * На десктопе не показывается: там остаётся обычная шапка с навигацией.
 */
import type { ReactNode } from "react";
import { BackButton } from "@/components/ui/BackButton";

/** backHref — кнопка «Назад» слева (куда вернуться, если истории переходов нет). */
export function PageTitleBar({ title, backHref }: { title: ReactNode; backHref?: string }) {
  return (
    <div data-page-title className="lg:hidden">
      <div aria-hidden className="h-[calc(3.5rem+env(safe-area-inset-top))] md:h-[calc(4rem+env(safe-area-inset-top))]" />
      <div className="fixed inset-x-0 top-0 z-40 bg-canvas pt-[env(safe-area-inset-top)]">
        <div className="relative">
          {backHref && <BackButton fallbackHref={backHref} className="absolute inset-y-0 left-0 z-10 px-3 sm:px-5" />}
          <h1 className={`flex h-14 items-center justify-center text-lg font-extrabold tracking-tight md:h-16 md:text-xl ${backHref ? "px-24" : "px-4"}`}>
            <span className="truncate">{title}</span>
          </h1>
        </div>
      </div>
    </div>
  );
}
