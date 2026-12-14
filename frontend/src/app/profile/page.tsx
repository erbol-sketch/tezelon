import type { Metadata } from "next";
import { Suspense } from "react";
import { PageTitleBar } from "@/components/layout/PageTitleBar";
import { Container } from "@/components/ui/Container";
import { ProfileView } from "./ProfileView";

export const metadata: Metadata = { title: "Профиль" };

export default function ProfilePage() {
  return (
    <>
      <PageTitleBar title="Профиль" />
      <Container className="py-5 sm:py-6">
        {/* на телефоне и планшете название — в PageTitleBar */}
        <h1 className="mb-5 hidden text-2xl font-extrabold tracking-tight lg:block">Профиль</h1>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}>
          <ProfileView />
        </Suspense>
      </Container>
    </>
  );
}
