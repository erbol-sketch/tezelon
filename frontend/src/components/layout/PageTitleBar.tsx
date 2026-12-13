/**
 * Заголовок страницы вместо шапки на телефоне и планшете (< lg): только название, всегда сверху экрана.
 * Закреплён через fixed + распорку той же высоты: sticky внутри <main> отпускал бы заголовок у подвала на коротких страницах.
 * Его наличие на странице скрывает обычную шапку (globals.css, body:has([data-page-title])) — без JS и мигания.
 * На десктопе не показывается: там остаётся обычная шапка с навигацией.
 */
export function PageTitleBar({ title }: { title: string }) {
  return (
    <div data-page-title className="lg:hidden">
      <div aria-hidden className="h-[calc(3.5rem+env(safe-area-inset-top))] md:h-[calc(4rem+env(safe-area-inset-top))]" />
      <div className="fixed inset-x-0 top-0 z-40 border-b border-ink-200 bg-surface pt-[env(safe-area-inset-top)]">
        <h1 className="flex h-14 items-center justify-center px-4 text-lg font-extrabold tracking-tight md:h-16 md:text-xl">{title}</h1>
      </div>
    </div>
  );
}
