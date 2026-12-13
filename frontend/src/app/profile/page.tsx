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
      <Container className="max-w-3xl py-6 sm:py-8">
        <Suspense fallback={<div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}>
          <ProfileView />
        </Suspense>
      </Container>
    </>
  );
}
