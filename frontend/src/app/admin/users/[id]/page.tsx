import type { Metadata } from "next";
import { UserWalletView } from "@/components/admin/WalletAdminViews";

export const metadata: Metadata = { title: "Пользователь" };

export default async function AdminUserPage({ params }: PageProps<"/admin/users/[id]">) {
  const { id } = await params;
  return <UserWalletView id={id} />;
}
