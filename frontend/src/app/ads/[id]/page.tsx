import type { Metadata } from "next";
import { Suspense } from "react";
import { AdDetailView } from "@/components/ads/AdDetailView";
import { BackButton } from "@/components/ui/BackButton";
import { Container } from "@/components/ui/Container";
import { ErrorState } from "@/components/ui/States";
import { T } from "@/i18n";
import { ApiError } from "@/lib/api/client";
import { plainError } from "@/lib/api/errors";
import { getAdvertisement } from "@/services/advertisements.service";
import { OwnerAdFallback } from "./OwnerAdFallback";

export const metadata: Metadata = { title: "Объявление" };

async function AdDetail({ params }: { params: PageProps<"/ads/[id]">["params"] }) {
  const { id } = await params;
  const result = await getAdvertisement(id, { cache: "no-store" }).then(
    (ad) => ({ ad, error: null }),
    (error: unknown) => ({ ad: null, error }),
  );
  if (result.ad) return <AdDetailView ad={result.ad} />;
  // 404 публично — возможно, это неопубликованное объявление текущего автора
  if (result.error instanceof ApiError && result.error.status === 404) return <OwnerAdFallback id={id} />;
  return <ErrorState error={plainError(result.error)} />;
}

export default function AdPage({ params }: PageProps<"/ads/[id]">) {
  return (
    <>
      {/* Телефон и планшет: панель с «Назад» вместо шапки сайта (globals.css, data-app-bar) */}
      <div data-app-bar className="sticky top-0 z-40 bg-canvas pt-[env(safe-area-inset-top)] lg:hidden">
        <div className="relative flex h-14 items-center justify-center md:h-16">
          <BackButton className="absolute inset-y-0 left-0 px-3 sm:px-5" />
          <span className="text-lg font-extrabold tracking-tight md:text-xl"><T k="title.ad" /></span>
        </div>
      </div>
      <Container className="py-4 lg:py-6">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}>
          <AdDetail params={params} />
        </Suspense>
      </Container>
    </>
  );
}
