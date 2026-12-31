import type { Metadata } from "next";
import { ProfileSubpage } from "@/components/profile/ProfileSubpage";
import { AppearanceSettings } from "@/components/theme/AppearanceSettings";
import { T } from "@/i18n";

export const metadata: Metadata = { title: "Настройки" };

export default function SettingsPage() {
  return (
    <ProfileSubpage title={<T k="settings.title" />}>
      <AppearanceSettings className="" />
    </ProfileSubpage>
  );
}
