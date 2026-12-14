"use client";

import { useSyncExternalStore } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";
import { readTheme, setTheme, subscribeTheme, type ThemeChoice } from "@/lib/theme";

const OPTIONS: Array<{ value: ThemeChoice; label: string; icon: IconName }> = [
  { value: "light", label: "Светлая", icon: "sun" },
  { value: "dark", label: "Тёмная", icon: "moon" },
  { value: "system", label: "Как в системе", icon: "monitor" },
];

/** Настройка темы (профиль). Выбор сохраняется в localStorage и применяется сразу. */
export function ThemeSetting({ className = "mt-6" }: { className?: string }) {
  // На сервере выбор неизвестен — до гидратации ни один вариант не отмечен
  const theme = useSyncExternalStore<ThemeChoice | null>(subscribeTheme, readTheme, () => null);
  return (
    <section className={cn("rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-6", className)} aria-labelledby="settings-title">
      <h2 id="settings-title" className="text-lg font-extrabold">Настройки</h2>
      <fieldset className="mt-3">
        <legend className="text-sm font-semibold text-ink-500">Тема оформления</legend>
        <div className="mt-2 grid grid-cols-3 gap-1 rounded-control bg-ink-100 p-1" role="radiogroup" aria-label="Тема оформления">
          {OPTIONS.map((o) => {
            const checked = theme === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => setTheme(o.value)}
                className={cn(
                  "flex h-10 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-bold transition-colors sm:text-sm",
                  checked ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900",
                )}
              >
                <Icon name={o.icon} size={16} /> <span className="truncate">{o.label}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}
