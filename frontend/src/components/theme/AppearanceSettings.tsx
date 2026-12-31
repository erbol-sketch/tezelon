"use client";

import { useSyncExternalStore } from "react";
import { useI18n } from "@/i18n";
import { Icon, type IconName } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";
import { LANGUAGES, THEME_LABEL, type ThemeChoice, THEMES } from "@/i18n/shared";
import { setLang } from "@/lib/lang";
import { readTheme, setTheme, subscribeTheme } from "@/lib/theme";

const THEME_ICON: Record<ThemeChoice, IconName> = { light: "sun", dark: "moon", system: "monitor" };
const GROUP = "mt-2 grid grid-cols-3 gap-1 rounded-control bg-ink-100 p-1";
const optionClass = (checked: boolean) =>
  cn(
    "flex h-10 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-bold transition-colors sm:text-sm",
    checked ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900",
  );

const noSubscription = () => () => {};

/** Настройки темы и языка (профиль). Выбор сохраняется в localStorage и применяется сразу. */
export function AppearanceSettings({ className = "mt-6" }: { className?: string }) {
  const { t, lang } = useI18n();
  // На сервере выбор неизвестен — до гидратации ни один вариант не отмечен
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false);
  const theme = useSyncExternalStore<ThemeChoice | null>(subscribeTheme, readTheme, () => null);
  return (
    <section className={cn("rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-6", className)} aria-labelledby="settings-title">
      <h2 id="settings-title" className="text-lg font-extrabold">{t("settings.title")}</h2>
      <fieldset className="mt-3">
        <legend className="text-sm font-semibold text-ink-500">{t("settings.theme")}</legend>
        <div className={GROUP} role="radiogroup" aria-label={t("settings.theme")}>
          {THEMES.map((value) => (
            <button key={value} type="button" role="radio" aria-checked={theme === value} onClick={() => setTheme(value)} className={optionClass(theme === value)}>
              <Icon name={THEME_ICON[value]} size={16} /> <span className="truncate">{t(THEME_LABEL[value])}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="text-sm font-semibold text-ink-500">{t("settings.language")}</legend>
        <div className={GROUP} role="radiogroup" aria-label={t("settings.language")}>
          {LANGUAGES.map((l) => {
            const checked = hydrated && lang === l.code;
            return (
              <button key={l.code} type="button" role="radio" aria-checked={checked} lang={l.code} onClick={() => setLang(l.code)} className={optionClass(checked)}>
                <span className="truncate">{l.label}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}
