import { Suspense } from "react";
import { HowItWorks } from "@/components/home/HowItWorks";
import { LatestAds } from "@/components/home/LatestAds";
import { MapTeaser } from "@/components/home/MapTeaser";
import { ButtonLink } from "@/components/ui/Button";
import { Container, SectionHeading } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { CardGridSkeleton } from "@/components/ui/States";

/** Главная: сразу объявления (GET /advertisements); карта — превью и раздел «Объявления». */
export default function Home() {
  return (
    <Container className="py-5 sm:py-6">
      <section id="latest" aria-labelledby="latest-title">
        <div className="mb-4 flex items-end justify-between gap-3">
          <h1 id="latest-title" className="text-xl font-extrabold tracking-tight sm:text-2xl">Свежие объявления</h1>
          <ButtonLink href="/map" variant="outline" size="sm" className="md:h-10">
            <Icon name="map" size={16} className="text-brand-700" />
            <span className="hidden sm:inline">На карте</span>
          </ButtonLink>
        </div>
        <Suspense fallback={<CardGridSkeleton />}>
          <LatestAds />
        </Suspense>
      </section>

      <div className="my-8 sm:my-10">
        <Suspense fallback={<div className="h-72 animate-pulse rounded-card bg-ink-100" />}>
          <MapTeaser />
        </Suspense>
      </div>

      <section id="how-it-works" className="scroll-mt-40">
        <SectionHeading title="Как разместить объявление" subtitle="Публикация возможна только на месте: это защищает поверхности от спама" />
        <HowItWorks />
      </section>
    </Container>
  );
}
