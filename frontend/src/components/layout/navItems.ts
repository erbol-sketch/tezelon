import type { IconName } from "@/components/ui/Icon";
import type { MessageKey } from "@/i18n/shared";

/** Разделы приложения: одна конфигурация для верхней (десктоп) и нижней (телефон, планшет) навигации. */
export const NAV_ITEMS: Array<{ href: string; label: MessageKey; icon: IconName; primary?: boolean }> = [
  { href: "/", label: "nav.home", icon: "house" },
  { href: "/map", label: "nav.ads", icon: "map" },
  { href: "/publish", label: "nav.create", icon: "plus", primary: true },
  { href: "/favorites", label: "nav.favorites", icon: "heart" },
  { href: "/profile", label: "nav.profile", icon: "user" },
];

/** Активный раздел: главная — только "/", карточка объявления относится к «Объявлениям». */
export const isActive = (href: string, pathname: string) => {
  if (href === "/") return pathname === "/";
  if (href === "/map") return pathname.startsWith("/map") || pathname.startsWith("/ads/");
  return pathname.startsWith(href);
};
