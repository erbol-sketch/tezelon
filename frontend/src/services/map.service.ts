import { apiFetch } from "@/lib/api/client";
import type { AdType, MapLocation } from "@/types/domain";

/** GET /map/advertisements — поверхности с активными объявлениями (без координат — весь город). */
export const getMapLocations = async (filters: { categoryId?: string; type?: AdType | "" } = {}) =>
  (await apiFetch<MapLocation[]>("/map/advertisements", { query: filters })).data;
