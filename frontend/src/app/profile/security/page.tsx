import type { Metadata } from "next";
import { ProfileSubpage } from "@/components/profile/ProfileSubpage";
import { SecurityView } from "./SecurityView";

export const metadata: Metadata = { title: "Безопасность и устройства" };

export default function SecurityPage() {
  return (
    <ProfileSubpage title="Безопасность">
      <SecurityView />
    </ProfileSubpage>
  );
}
