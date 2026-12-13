import { apiFetch } from "@/lib/api/client";
import type { Location } from "@/types/domain";

/** GET /locations — одобренные активные поверхности. */
export const listLocations = async () => (await apiFetch<Location[]>("/locations", { query: { limit: 100 } })).data;

/** GET /locations/nearby — ближайшие поверхности с distanceMeters. */
export const listNearbyLocations = async (lat: number, lng: number, radius = 3000) =>
  (await apiFetch<Location[]>("/locations/nearby", { query: { lat, lng, radius, limit: 50 } })).data;

/** Группы объявлений в радиусе от точки (GET /locations/nearby, отбираем kind = group), ближайшие первыми. */
export const listNearbyGroups = async (lat: number, lng: number, radius: number) =>
  (await listNearbyLocations(lat, lng, radius)).filter((l) => l.kind === "group");

/** GET /locations/:id — поверхность со свободными местами (availableSlots). */
export const getLocation = async (id: string) => (await apiFetch<Location>(`/locations/${id}`)).data;
