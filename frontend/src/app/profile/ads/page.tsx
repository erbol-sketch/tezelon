import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileSubpage } from "@/components/profile/ProfileSubpage";
import { MyAdsList } from "./MyAdsList";

export const metadata: Metadata = { title: "Мои объявления" };

export default function MyAdsPage() {
  return (
    <ProfileSubpage title="Мои объявления">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}>
        <MyAdsList />
      </Suspense>
    </ProfileSubpage>
  );
}
