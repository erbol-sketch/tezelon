import type { Metadata } from "next";
import { ProfileSubpage } from "@/components/profile/ProfileSubpage";
import { HistoryView } from "@/components/wallet/WalletViews";
import { T } from "@/i18n";

export const metadata: Metadata = { title: "История операций", robots: { index: false, follow: false } };

export default function WalletHistoryPage() {
  return (
    <ProfileSubpage title={<T k="wallet.history" />}>
      <HistoryView />
    </ProfileSubpage>
  );
}
