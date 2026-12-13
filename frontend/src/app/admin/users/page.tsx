import type { Metadata } from "next";
import { UsersView } from "@/components/admin/UsersView";

export const metadata: Metadata = { title: "Пользователи" };

export default function AdminUsersPage() {
  return <UsersView />;
}
