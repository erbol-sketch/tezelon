import { getMapLocations } from "@/services/map.service";
import type { MapLocation } from "@/types/domain";
import { MapTeaserView } from "./MapTeaserView";

/** Переход к карте с главной: превью с реальными поверхностями из GET /map/advertisements. */
export async function MapTeaser() {
  let locations: MapLocation[] = [];
  try {
    locations = await getMapLocations();
  } catch {
    // превью необязательно: при ошибке показываем блок без маркеров
  }
  return <MapTeaserView locations={locations} />;
}
