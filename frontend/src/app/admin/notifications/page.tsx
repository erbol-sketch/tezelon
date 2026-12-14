import type { Metadata } from "next";
import { BroadcastView } from "@/components/admin/BroadcastView";

export const metadata: Metadata = { title: "Рассылка" };

export default function AdminNotificationsPage() {
  return <BroadcastView />;
}
