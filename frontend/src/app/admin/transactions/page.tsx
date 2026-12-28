import type { Metadata } from "next";
import { TransactionsView } from "@/components/admin/WalletAdminViews";

export const metadata: Metadata = { title: "Транзакции" };

export default function AdminTransactionsPage() {
  return <TransactionsView />;
}
