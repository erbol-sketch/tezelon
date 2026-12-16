import { Suspense } from "react";
import { LatestAds } from "@/components/home/LatestAds";
import { MapTeaser } from "@/components/home/MapTeaser";
import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { CardGridSkeleton } from "@/components/ui/States";
import { Greeting } from "@/components/home/Greeting";
import { T } from "@/i18n";

/** Главная: сразу объявления (GET /advertisements); карта — превью и раздел «Объявления». */
export default function Home() {
  return (
    <Container className="py-5 sm:py-6">
      {/* Десктоп: приветствие над разделом (на телефоне и планшете — в шапке над поиском) */}
      <Greeting className="mb-6 hidden lg:block" />
      <section id="latest" aria-labelledby="latest-title">
        <div className="mb-4 flex items-end justify-between gap-3">
          <h1 id="latest-title" className="text-xl font-extrabold tracking-tight sm:text-2xl"><T k="home.latest" /></h1>
          <ButtonLink href="/map" variant="outline" size="sm" className="md:h-10">
            <Icon name="map" size={16} className="text-brand-700" />
            <span className="hidden sm:inline"><T k="home.onMap" /></span>
          </ButtonLink>
        </div>
        <Suspense fallback={<CardGridSkeleton />}>
          <LatestAds />
        </Suspense>
      </section>

      <div className="mt-8 sm:mt-10">
        <Suspense fallback={<div className="h-72 animate-pulse rounded-card bg-ink-100" />}>
          <MapTeaser />
        </Suspense>
      </div>
    </Container>
  );
}
