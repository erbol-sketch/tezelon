import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Logo } from "@/components/ui/Logo";
import { T } from "@/i18n";
import type { MessageKey } from "@/i18n/shared";
import { DEFAULT_CATEGORY_SLUGS } from "@/lib/categoryStyle";

const COLUMNS: { title: MessageKey; links: [label: MessageKey, href: string][] }[] = [
  { title: "footer.platform", links: [["title.map", "/map"], ["home.latest", "/#latest"]] },
  { title: "category.many", links: DEFAULT_CATEGORY_SLUGS.slice(0, 5).map((slug) => [`category.${slug}` as MessageKey, `/map?category=${slug}`]) },
];

/** Подвал — только на десктопе (≥ lg): на телефоне и планшете разделы доступны в нижней навигации. */
export function Footer() {
  return (
    <footer className="mt-12 hidden border-t border-ink-200 bg-surface text-ink-500 lg:block">
      <Container className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-relaxed">
            <T k="footer.about" />
          </p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h3 className="text-sm font-bold text-ink-900"><T k={col.title} /></h3>
            <ul className="mt-4 space-y-2 text-sm">
              {col.links.map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="hover:text-brand-700"><T k={label} /></Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Container>
      <div className="border-t border-ink-200">
        <Container className="flex flex-wrap justify-between gap-2 py-5 text-xs text-ink-500">
          <span>© 2026 TezElon</span>
          <span><T k="footer.tagline" /></span>
        </Container>
      </div>
    </footer>
  );
}
