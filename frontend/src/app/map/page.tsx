import type { Metadata } from "next";
import { Suspense } from "react";
import { MapExplorer } from "@/components/map/MapExplorer";

export const metadata: Metadata = { title: "Карта объявлений" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function MapWithParams({ searchParams }: { searchParams: PageProps<"/map">["searchParams"] }) {
  const sp = await searchParams;
  const q = first(sp.q);
  const category = first(sp.category);
  const surface = first(sp.surface) || undefined;
  // key: новый поиск из шапки сбрасывает состояние фильтров
  return <MapExplorer key={`${q}|${category}|${surface}`} variant="full" initialQuery={q} initialCategory={category} initialSurfaceId={surface} />;
}

export default function MapPage({ searchParams }: PageProps<"/map">) {
  return (
    <div className="lg:-mb-12">
      <Suspense fallback={<div className="h-[calc(100vh-11rem)] animate-pulse bg-ink-100" />}>
        <MapWithParams searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
