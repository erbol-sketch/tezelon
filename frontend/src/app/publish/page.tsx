import type { Metadata } from "next";
import { Suspense } from "react";
import { HowItWorks } from "@/components/home/HowItWorks";
import { PageTitleBar } from "@/components/layout/PageTitleBar";
import { PublishFlow } from "@/components/publish/PublishFlow";
import { Container } from "@/components/ui/Container";

export const metadata: Metadata = { title: "Разместить объявление" };

async function FlowWithParams({ searchParams }: { searchParams: PageProps<"/publish">["searchParams"] }) {
  const surface = (await searchParams).surface;
  return <PublishFlow initialSurfaceId={typeof surface === "string" ? surface : undefined} />;
}

/** Раздел «Разместить»: ?surface=<id> — поверхность, выбранная на карте. */
export default function PublishPage({ searchParams }: PageProps<"/publish">) {
  return (
    <>
      <PageTitleBar title="Разместить" />
      <Container className="max-w-3xl py-6 sm:py-8">
        {/* на телефоне и планшете название — в PageTitleBar */}
        <h1 className="mb-1 hidden text-2xl font-extrabold tracking-tight sm:text-3xl lg:block">Разместить объявление</h1>
        <p className="mb-6 text-ink-500">Объявление размещается на конкретной поверхности города после снимка на месте и модерации.</p>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}>
          <FlowWithParams searchParams={searchParams} />
        </Suspense>
        <h2 className="mb-4 mt-10 text-lg font-extrabold">Как это работает</h2>
        <HowItWorks />
      </Container>
    </>
  );
}
