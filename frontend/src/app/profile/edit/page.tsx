import type { Metadata } from "next";
import { ProfileSubpage } from "@/components/profile/ProfileSubpage";
import { EditProfileForm } from "./EditProfileForm";

export const metadata: Metadata = { title: "Редактировать профиль" };

export default function EditProfilePage() {
  return (
    <ProfileSubpage title="Личные данные">
      <EditProfileForm />
    </ProfileSubpage>
  );
}
