import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";
import { CategoryNav } from "./CategoryNav";
import { DesktopNav } from "./DesktopNav";
import { HeaderAuth } from "./HeaderAuth";
import { SearchBar } from "./SearchBar";

/**
 * Шапка. Десктоп (≥ lg): логотип · разделы · поиск · Войти / Регистрация / Разместить, липкая.
 * Телефон и планшет: логотип и вход в одной строке, поиск под ними; разделы — в нижней навигации.
 */
export function Header() {
  return (
    <header className="bg-white lg:sticky lg:top-0 lg:z-40">
      <div className="border-b border-ink-200">
        <Container className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3 lg:flex-nowrap">
          <Logo />
          <DesktopNav />
          <SearchBar className="order-last basis-full lg:order-none lg:basis-auto lg:flex-1" />
          <div className="ml-auto flex items-center gap-2">
            <HeaderAuth />
            <ButtonLink href="/publish" className="hidden lg:inline-flex">
              <Icon name="plus" size={18} /> Разместить
            </ButtonLink>
          </div>
        </Container>
      </div>
      <nav className="border-b border-ink-200 bg-white" aria-label="Категории">
        <Container className="flex gap-2 overflow-x-auto py-2.5 [scrollbar-width:none]">
          <CategoryNav />
        </Container>
      </nav>
    </header>
  );
}
