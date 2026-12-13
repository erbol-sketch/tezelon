import type { Metadata } from "next";
import { Suspense } from "react";
import { AdDetailView } from "@/components/ads/AdDetailView";
import { Container } from "@/components/ui/Container";
import { ErrorState } from "@/components/ui/States";
import { ApiError } from "@/lib/api/client";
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
  return <ErrorState error={result.error} />;
}

export default function AdPage({ params }: PageProps<"/ads/[id]">) {
  return (
    <Container className="py-6">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}>
        <AdDetail params={params} />
      </Suspense>
    </Container>
  );
}
