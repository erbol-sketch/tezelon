import type { Metadata } from "next";
import { ProfileSubpage } from "@/components/profile/ProfileSubpage";
import { T } from "@/i18n";
import { EditProfileForm } from "./EditProfileForm";

export const metadata: Metadata = { title: "Редактировать профиль" };

export default function EditProfilePage() {
  return (
    <ProfileSubpage title={<T k="profile.personal" />}>
      <EditProfileForm />
    </ProfileSubpage>
  );
}
