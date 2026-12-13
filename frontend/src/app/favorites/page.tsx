import type { Metadata } from "next";
import { PageTitleBar } from "@/components/layout/PageTitleBar";
import { Container } from "@/components/ui/Container";
import { FavoritesList } from "./FavoritesList";

export const metadata: Metadata = { title: "Избранное" };

export default function FavoritesPage() {
  return (
    <>
      <PageTitleBar title="Избранное" />
      <Container className="py-5 sm:py-6">
        {/* на телефоне и планшете название — в PageTitleBar */}
        <h1 className="hidden text-xl font-extrabold tracking-tight sm:text-2xl lg:block">Избранное</h1>
        <p className="mb-4 mt-0.5 text-sm text-ink-500">Сохраняется в этом браузере: синхронизации избранного с аккаунтом в API пока нет.</p>
        <FavoritesList />
      </Container>
    </>
  );
}
