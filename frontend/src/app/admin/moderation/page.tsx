import type { Metadata } from "next";
import { ModerationQueue } from "@/components/admin/ModerationQueue";

export const metadata: Metadata = { title: "Модерация" };

export default function AdminModerationPage() {
  return <ModerationQueue />;
}
