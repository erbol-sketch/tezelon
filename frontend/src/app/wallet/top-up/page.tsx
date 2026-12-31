import type { Metadata } from "next";
import { Suspense } from "react";
import { PageTitleBar } from "@/components/layout/PageTitleBar";
import { BackButton } from "@/components/ui/BackButton";
import { Container } from "@/components/ui/Container";
import { TopUpView } from "@/components/wallet/WalletViews";
import { T } from "@/i18n";
import { safeReturnPath } from "@/i18n/shared/wallet";

export const metadata: Metadata = { title: "Пополнение баланса", robots: { index: false, follow: false } };

/** from — внутренний путь, куда вернуться без истории браузера (публикация, профиль, кошелёк). */
async function TopUpContent({ searchParams }: { searchParams: PageProps<"/wallet/top-up">["searchParams"] }) {
  const from = safeReturnPath((await searchParams).from, "/wallet");
  return (
    <>
      <PageTitleBar title={<T k="topup.title" />} backHref={from} />
      <Container className="max-w-xl py-5 sm:py-6">
        <div className="mb-5 hidden items-center gap-4 lg:flex">
          <BackButton fallbackHref={from} />
          <h1 className="text-2xl font-extrabold tracking-tight">
            <T k="topup.title" />
          </h1>
        </div>
        <TopUpView from={from} />
      </Container>
    </>
  );
}

export default function TopUpPage({ searchParams }: PageProps<"/wallet/top-up">) {
  return (
    <Suspense fallback={<Container className="max-w-xl py-6"><div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" /></Container>}>
      <TopUpContent searchParams={searchParams} />
    </Suspense>
  );
}
