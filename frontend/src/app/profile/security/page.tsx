import type { Metadata } from "next";
import { ProfileSubpage } from "@/components/profile/ProfileSubpage";
import { T } from "@/i18n";
import { SecurityView } from "./SecurityView";

export const metadata: Metadata = { title: "Безопасность и устройства" };

export default function SecurityPage() {
  return (
    <ProfileSubpage title={<T k="profile.securityShort" />}>
      <SecurityView />
    </ProfileSubpage>
  );
}
