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
 */
export function Header() {
  return (
    <header className="bg-surface lg:sticky lg:top-0 lg:z-40">
      <div className="border-b border-ink-200">
        <Container className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3 lg:flex-nowrap">
          <Logo />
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
