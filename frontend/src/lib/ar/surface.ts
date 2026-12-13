/**
 * Проверка пригодности физической поверхности для виртуальной листовки по данным WebXR Plane Detection.
 * Чистая геометрия без обращения к браузеру — входные данные берутся из XRFrame (позы и полигоны плоскостей).
 *
 * Матрицы — 4×4 column-major (как XRRigidTransform.matrix). Полигон плоскости задан в её
 * локальных координатах (x, z), нормаль плоскости — локальная ось +Y (спецификация Plane Detection).
 * Мировая ось +Y референс-пространства 'local' направлена вверх (против гравитации).
 */

export type SurfaceStatus =
  | "searching" // луч из центра экрана не попадает ни в одну обнаруженную плоскость
  | "not_vertical" // попали в горизонтальную плоскость (пол, стол)
  | "oblique" // камера смотрит на поверхность под слишком острым углом
  | "too_far" // поверхность дальше допустимого
  | "too_small" // плоскость меньше листовки
  | "off_center" // плоскость достаточно большая, но листовка выходит за её край
  | "ok";

export interface PlaneInput {
  /** Поза плоскости (planeSpace) в референс-пространстве. */
  matrix: ArrayLike<number>;
  /** Вершины полигона плоскости в её локальных координатах. */
  polygon: ReadonlyArray<{ x: number; z: number }>;
  orientation?: "horizontal" | "vertical" | string;
}

export interface SurfaceOptions {
  flyerWidth: number; // м
  flyerHeight: number; // м
  maxDistance: number; // м
  /** Минимальный косинус угла между лучом камеры и нормалью поверхности. */
  minFacing: number;
}

export interface SurfaceResult {
  status: SurfaceStatus;
  distance?: number;
}

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const col = (m: ArrayLike<number>, i: number): V3 => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]];

/** Точка внутри многоугольника (метод луча; полигон ARCore выпуклый, но метод общий). */
export const insidePolygon = (px: number, pz: number, poly: ReadonlyArray<{ x: number; z: number }>) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > pz !== b.z > pz && px < ((b.x - a.x) * (pz - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
};

/** Протяжённость полигона вдоль направления (ux, uz) в плоскости. */
const extent = (poly: ReadonlyArray<{ x: number; z: number }>, ux: number, uz: number) => {
  let min = Infinity;
  let max = -Infinity;
  for (const p of poly) {
    const s = p.x * ux + p.z * uz;
    min = Math.min(min, s);
    max = Math.max(max, s);
  }
  return max - min;
};

// Порядок «серьёзности» отказа: показываем причину для ближайшей к успеху плоскости
const RANK: Record<SurfaceStatus, number> = { searching: 0, not_vertical: 1, oblique: 2, too_far: 3, too_small: 4, off_center: 5, ok: 6 };

/**
 * Оценивает плоскость, в которую попадает луч из центра экрана (взгляд камеры, ось −Z вида).
 * Листовка (прямоугольник flyerWidth × flyerHeight, вертикально «по гравитации») центрируется в точке попадания
 * и должна целиком лежать внутри полигона плоскости.
 */
export function evaluateSurface(viewerMatrix: ArrayLike<number>, planes: Iterable<PlaneInput>, opt: SurfaceOptions): SurfaceResult {
  const origin = col(viewerMatrix, 3);
  const z = col(viewerMatrix, 2);
  const forward: V3 = [-z[0], -z[1], -z[2]];

  let best: SurfaceResult & { t: number } = { status: "searching", t: Infinity };
  for (const plane of planes) {
    const m = plane.matrix;
    const ax = col(m, 0); // локальная X в мире
    const n = col(m, 1); // нормаль
    const az = col(m, 2); // локальная Z в мире
    const o = col(m, 3);

    const denom = dot(n, forward);
    if (Math.abs(denom) < 1e-6) continue;
    const t = dot(n, sub(o, origin)) / denom;
    if (t <= 0) continue;
    const hit: V3 = [origin[0] + forward[0] * t, origin[1] + forward[1] * t, origin[2] + forward[2] * t];
    const rel = sub(hit, o);
    const hx = dot(rel, ax);
    const hz = dot(rel, az);
    if (!insidePolygon(hx, hz, plane.polygon)) continue;

    let status: SurfaceStatus;
    // «Вверх» (мировая +Y), спроецированный на плоскость: у вертикальной плоскости длина ≈ 1, у горизонтальной ≈ 0
    const ux0 = ax[1];
    const uz0 = az[1];
    const upLen = Math.hypot(ux0, uz0);
    if (plane.orientation === "horizontal" || upLen < 0.8) status = "not_vertical";
    else if (Math.abs(denom) < opt.minFacing) status = "oblique";
    else if (t > opt.maxDistance) status = "too_far";
    else {
      const ux = ux0 / upLen;
      const uz = uz0 / upLen;
      const rx = uz; // перпендикуляр к «вверх» внутри плоскости
      const rz = -ux;
      if (extent(plane.polygon, ux, uz) < opt.flyerHeight || extent(plane.polygon, rx, rz) < opt.flyerWidth) status = "too_small";
      else {
        const hw = opt.flyerWidth / 2;
        const hh = opt.flyerHeight / 2;
        // углы и середины сторон листовки
        const pts: Array<[number, number]> = [
          [-1, -1], [1, -1], [1, 1], [-1, 1],
          [0, -1], [0, 1], [-1, 0], [1, 0],
        ];
        const fits = pts.every(([sr, su]) => insidePolygon(hx + rx * sr * hw + ux * su * hh, hz + rz * sr * hw + uz * su * hh, plane.polygon));
        status = fits ? "ok" : "off_center";
      }
    }
    // Ближайшая плоскость перекрывает дальние; при равенстве — лучший статус
    if (t < best.t - 0.05 || (Math.abs(t - best.t) <= 0.05 && RANK[status] > RANK[best.status])) best = { status, distance: t, t };
  }
  return best.status === "searching" ? { status: "searching" } : { status: best.status, distance: best.distance };
}
