import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { BottomNav } from "@/components/layout/BottomNav";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { ThemeWatcher } from "@/components/theme/ThemeWatcher";
import { DocumentLanguage } from "@/i18n/DocumentLanguage";
import { AuthProvider } from "@/hooks/useAuth";
import { LANG_INIT_SCRIPT } from "@/lib/lang";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Onest — мягкий современный гротеск с полноценной кириллицей (вариативный, 100–900).
// Самостоятельный хостинг через next/font, метрики запасного шрифта подстраиваются — без скачка текста.
const onest = Onest({
  variable: "--font-onest",
  subsets: ["latin", "cyrillic"],
  display: "swap",
});

// Иконки вкладки и главного экрана — файлы app/favicon.ico, app/icon.png, app/apple-icon.png; PWA — app/manifest.ts
export const metadata: Metadata = {
  title: { default: "TezElon — объявления на карте города", template: "%s · TezElon" },
  description: "Цифровые объявления на реальных поверхностях города: остановках, стенах и стендах.",
  applicationName: "TezElon",
  appleWebApp: { capable: true, title: "TezElon", statusBarStyle: "default" },
};

// viewportFit: cover — контент под «чёлкой» и home indicator iPhone, отступы задаются через safe-area-inset
export const viewport: Viewport = { themeColor: "#f2f8f4", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-theme и lang ставит скрипт до отрисовки — атрибуты <html> на сервере и в браузере отличаются намеренно
    <html lang="ru" className={`${onest.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT + LANG_INIT_SCRIPT }} />
      </head>
      {/* На телефоне и планшете — отступ под нижнюю навигацию (4–4.5rem + safe area) */}
      <body className="flex min-h-full flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] font-sans md:pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <ThemeWatcher />
        <DocumentLanguage />
        <AuthProvider>
          <Header />
          <main className="flex-1">{children}</main>
          <Footer />
          <BottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}
