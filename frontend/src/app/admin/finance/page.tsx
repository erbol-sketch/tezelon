import type { Metadata } from "next";
import { FinanceView } from "@/components/admin/FinanceView";

export const metadata: Metadata = { title: "Финансы" };

export default function AdminFinancePage() {
  return <FinanceView />;
}
