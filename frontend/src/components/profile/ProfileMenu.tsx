import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";

/** Группа пунктов профиля: белая карточка, пункты разделены линией. */
export function MenuGroup({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      {title && <h2 className="mb-2 px-1 text-sm font-bold text-ink-500">{title}</h2>}
      <ul className="divide-y divide-ink-200 overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card">{children}</ul>
    </section>
  );
}

type Target = { href: string; external?: boolean; onClick?: never } | { onClick: () => void; href?: never; external?: never };

/** Пункт профиля: иконка в круге, название, подпись и стрелка. Ссылка (внутренняя/внешняя) или кнопка. */
export function MenuRow({ icon, label, hint, danger = false, ...target }: { icon: IconName; label: string; hint?: string; danger?: boolean } & Target) {
  const className = "flex h-[4.25rem] w-full items-center gap-3 px-4 text-left transition-colors hover:bg-ink-50 focus-visible:-outline-offset-2";
  const content = (
    <>
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", danger ? "bg-danger-50 text-danger-600" : "bg-brand-50 text-brand-700")}>
        <Icon name={icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate font-semibold", danger && "text-danger-600")}>{label}</span>
        {hint && <span className="block truncate text-sm text-ink-500">{hint}</span>}
      </span>
      {!danger && <Icon name="chevronRight" size={18} className="shrink-0 text-ink-400" />}
    </>
  );

  return (
    <li>
      {target.onClick ? (
        <button type="button" onClick={target.onClick} className={className}>
          {content}
        </button>
      ) : target.external || /^(tel|mailto):/.test(target.href) ? (
        <a href={target.href} className={className} {...(target.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {content}
        </a>
      ) : (
        <Link href={target.href} className={className}>
          {content}
        </Link>
      )}
    </li>
  );
}
