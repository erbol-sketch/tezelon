import type { Metadata } from "next";
import { ProfileSubpage } from "@/components/profile/ProfileSubpage";
import { WalletView } from "@/components/wallet/WalletViews";
import { T } from "@/i18n";

export const metadata: Metadata = { title: "Мой кошелёк", robots: { index: false, follow: false } };

export default function WalletPage() {
  return (
    <ProfileSubpage title={<T k="wallet.title" />}>
      <WalletView />
    </ProfileSubpage>
  );
}
