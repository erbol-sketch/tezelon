import type { Metadata } from "next";
import { LocationsQueue } from "@/components/admin/LocationsQueue";

export const metadata: Metadata = { title: "Поверхности" };

export default function AdminLocationsPage() {
  return <LocationsQueue />;
}
