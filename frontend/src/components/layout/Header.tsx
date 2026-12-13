import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";
import { DesktopNav } from "./DesktopNav";
import { HeaderAuth } from "./HeaderAuth";
import { SearchBar } from "./SearchBar";

/**
 * Шапка. Десктоп (≥ lg): логотип · разделы · поиск · Войти / Регистрация / Разместить, липкая.
 * Телефон и планшет: логотип и вход в одной строке, поиск под ними; разделы — в нижней навигации.
 * Категория выбирается внутри поля поиска (на /map — в панели карты).
 * Закреплена сверху при прокрутке на всех размерах экрана (sticky), с учётом safe area iPhone.
 * На страницах с PageTitleBar (Разместить, Избранное, Профиль) на телефоне и планшете шапку заменяет заголовок,
 * на десктопе скрывается только поиск — правила в globals.css.
 */
export function Header() {
  return (
    <header data-site-header className="sticky top-0 z-40 bg-surface pt-[env(safe-area-inset-top)]">
      <div className="border-b border-ink-200">
        <Container className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3 lg:flex-nowrap">
          <Logo preload />
          <DesktopNav />
          <SearchBar className="order-last basis-full lg:order-none lg:basis-auto lg:flex-1" />
          <div className="ml-auto flex items-center gap-2">
            <HeaderAuth />
            <ButtonLink href="/publish" className="max-lg:hidden">
              <Icon name="plus" size={18} /> Разместить
            </ButtonLink>
          </div>
        </Container>
      </div>
    </header>
  );
}
