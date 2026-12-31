import type { Metadata } from "next";
import { PageTitleBar } from "@/components/layout/PageTitleBar";
import { Container } from "@/components/ui/Container";
import { T } from "@/i18n";
import { FavoritesList } from "./FavoritesList";

export const metadata: Metadata = { title: "Избранное" };

export default function FavoritesPage() {
  return (
    <>
      <PageTitleBar title={<T k="nav.favorites" />} />
      <Container className="py-5 sm:py-6">
        {/* на телефоне и планшете название — в PageTitleBar */}
        <h1 className="mb-4 hidden text-xl font-extrabold tracking-tight sm:text-2xl lg:block"><T k="nav.favorites" /></h1>
        <FavoritesList />
      </Container>
    </>
  );
}
