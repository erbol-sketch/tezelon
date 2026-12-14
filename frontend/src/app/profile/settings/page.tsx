import type { Metadata } from "next";
import { ProfileSubpage } from "@/components/profile/ProfileSubpage";
import { ThemeSetting } from "@/components/theme/ThemeSetting";

export const metadata: Metadata = { title: "Настройки" };

export default function SettingsPage() {
  return (
    <ProfileSubpage title="Настройки">
      <ThemeSetting className="" />
    </ProfileSubpage>
  );
}
