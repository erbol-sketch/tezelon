import type { Metadata } from "next";
import { AdminDashboard } from "@/components/admin/AdminDashboard";

export const metadata: Metadata = { title: "Обзор" };

export default function AdminPage() {
  return <AdminDashboard />;
}
