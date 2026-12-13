import { apiFetch } from "@/lib/api/client";
import type { AdType, MapLocation } from "@/types/domain";

/**
 * GET /map/advertisements — группы и поверхности с активными объявлениями.
 * bbox "minLng,minLat,maxLng,maxLat" — только видимая область карты (без него — все, до лимита backend).
 */
export const getMapLocations = async (filters: { categoryId?: string; type?: AdType | ""; bbox?: string } = {}) =>
  (await apiFetch<MapLocation[]>("/map/advertisements", { query: filters })).data;
