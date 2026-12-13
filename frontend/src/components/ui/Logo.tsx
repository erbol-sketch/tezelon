import Link from "next/link";
import { cn } from "@/lib/cn";

/** Знак TezElon: метка-«пин» с листовкой внутри + словесный знак. */
export function Logo({ inverse = false, className }: { inverse?: boolean; className?: string }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2", className)} aria-label="TezElon — на главную">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
        <rect width="34" height="34" rx="9" fill="#0f7a42" />
        <path d="M17 27s7-6 7-11.5a7 7 0 1 0-14 0C10 21 17 27 17 27Z" fill="#ffc93d" />
        <rect x="14" y="11.5" width="6" height="7" rx="1" fill="#1b211f" />
        <path d="M15.3 13.6h3.4M15.3 15.8h2.2" stroke="#ffc93d" strokeWidth="1" strokeLinecap="round" />
      </svg>
      <span className={cn("text-xl font-extrabold tracking-tight", inverse ? "text-white" : "text-ink-900")}>
        Tez<span className={inverse ? "text-signal-400" : "text-brand-600"}>Elon</span>
      </span>
    </Link>
  );
}
