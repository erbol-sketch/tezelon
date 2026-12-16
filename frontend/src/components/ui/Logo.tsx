"use client";

import Image from "next/image";
import Link from "next/link";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";

/**
 * Логотип TezElon из исходников бренда (public/branding): знак «TE» + словесный знак «TEZELON».
 * Файлы *-96 / *-48 — уменьшенные копии исходников (×3 для экранов высокой плотности), отдаются как есть.
 * В тёмной теме — вариант словесного знака со светлыми буквами «TEZ» (переключение в globals.css, без мигания).
 */
export function Logo({ className, preload = false }: { className?: string; preload?: boolean }) {
  const { t } = useI18n();
  return (
    <Link href="/" className={cn("inline-flex shrink-0 items-center gap-2", className)} aria-label={t("nav.logoLabel")}>
      <Image src="/branding/tezelon-icon-96.png" alt="" width={38} height={32} unoptimized preload={preload} className="h-8 w-auto" />
      <Image src="/branding/tezelon-wordmark-48.png" alt="" width={108} height={16} unoptimized preload={preload} className="tz-logo-light h-4 w-auto" />
      <Image src="/branding/tezelon-wordmark-dark-48.png" alt="" width={108} height={16} unoptimized className="tz-logo-dark h-4 w-auto" />
    </Link>
  );
}
