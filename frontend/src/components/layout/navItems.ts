import type { IconName } from "@/components/ui/Icon";

/** Разделы приложения: одна конфигурация для верхней (десктоп) и нижней (телефон, планшет) навигации. */
export const NAV_ITEMS: Array<{ href: string; label: string; icon: IconName; primary?: boolean }> = [
  { href: "/", label: "Главная", icon: "house" },
  { href: "/map", label: "Объявления", icon: "map" },
  { href: "/publish", label: "Разместить", icon: "plus", primary: true },
  { href: "/favorites", label: "Избранное", icon: "heart" },
  { href: "/profile", label: "Профиль", icon: "user" },
];

/** Активный раздел: главная — только "/", карточка объявления относится к «Объявлениям». */
export const isActive = (href: string, pathname: string) => {
  if (href === "/") return pathname === "/";
  if (href === "/map") return pathname.startsWith("/map") || pathname.startsWith("/ads/");
  return pathname.startsWith(href);
};
