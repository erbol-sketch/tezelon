/**
 * WebXR-сессия immersive-ar с Plane Detection для проверки поверхности под листовку.
 *
 * Работает только там, где браузер реально отдаёт обнаруженные плоскости (XRFrame.detectedPlanes):
 * Chrome для Android на устройствах с ARCore (в части версий — после включения флага WebXR Plane Detection / Incubations).
 * На iOS Safari, в десктопных браузерах и WebView immersive-ar недоступен — это честно сообщается как неподдерживаемый режим.
 * Никакой имитации: статус вычисляется только из геометрии плоскостей текущего кадра.
 *
 * Типы WebXR не входят в lib.dom TypeScript — ниже минимальные описания используемой части API.
 */
import { evaluateSurface, type PlaneInput, type SurfaceOptions, type SurfaceResult } from "./surface";

interface XRPoseLike { transform: { matrix: Float32Array } }
interface XRPlaneLike {
  planeSpace: unknown;
  polygon: ReadonlyArray<DOMPointReadOnly>;
  orientation?: string;
}
interface XRFrameLike {
  detectedPlanes?: Iterable<XRPlaneLike>;
  getViewerPose(space: unknown): XRPoseLike | null;
  getPose(space: unknown, base: unknown): XRPoseLike | null;
}
interface XRSessionLike extends EventTarget {
  enabledFeatures?: ReadonlyArray<string>;
  requestReferenceSpace(type: string): Promise<unknown>;
  requestAnimationFrame(cb: (t: number, frame: XRFrameLike) => void): number;
  updateRenderState(state: { baseLayer: unknown }): void;
  end(): Promise<void>;
}
interface XRSystemLike {
  isSessionSupported(mode: string): Promise<boolean>;
  requestSession(mode: string, init: object): Promise<XRSessionLike>;
}
type XRWebGLLayerCtor = new (session: XRSessionLike, gl: WebGLRenderingContext) => { framebuffer: WebGLFramebuffer | null };

const xrSystem = () => (typeof navigator !== "undefined" ? (navigator as Navigator & { xr?: XRSystemLike }).xr : undefined);

export type ArSupport = { supported: true } | { supported: false; reason: string };

/** Проверка без запуска сессии. isSessionSupported не сообщает о plane-detection — это выясняется при запросе сессии. */
export async function checkArSupport(): Promise<ArSupport> {
  if (typeof window === "undefined") return { supported: false, reason: "Нет окна браузера." };
  if (!window.isSecureContext) return { supported: false, reason: "AR работает только по https." };
  const xr = xrSystem();
  if (!xr) return { supported: false, reason: "Браузер не поддерживает WebXR. На iPhone и iPad (Safari) AR-режим для сайтов недоступен." };
  const XRWebGLLayer = (window as Window & { XRWebGLLayer?: XRWebGLLayerCtor }).XRWebGLLayer;
  if (!XRWebGLLayer) return { supported: false, reason: "Браузер не поддерживает WebXR-рендеринг." };
  try {
    if (!(await xr.isSessionSupported("immersive-ar"))) {
      return { supported: false, reason: "Устройство или браузер не поддерживает AR-сессии (immersive-ar). Нужен Chrome для Android с ARCore." };
    }
  } catch {
    return { supported: false, reason: "Браузер запретил проверку AR (политика безопасности страницы)." };
  }
  return { supported: true };
}

export interface SurfaceCheckHandle {
  end(): Promise<void>;
}

/**
 * Запускает AR-сессию (вызывать из обработчика нажатия). overlayRoot показывается поверх изображения камеры (DOM Overlay).
 * onResult вызывается на каждом кадре; onEnd — при завершении сессии (в т. ч. системной кнопкой «Назад»).
 */
export async function startSurfaceCheck(
  overlayRoot: HTMLElement,
  options: SurfaceOptions,
  onResult: (r: SurfaceResult) => void,
  onEnd: () => void,
): Promise<SurfaceCheckHandle> {
  const xr = xrSystem();
  const XRWebGLLayer = (window as Window & { XRWebGLLayer?: XRWebGLLayerCtor }).XRWebGLLayer;
  if (!xr || !XRWebGLLayer) throw new ArUnsupportedError("Браузер не поддерживает WebXR.");

  let session: XRSessionLike;
  try {
    session = await xr.requestSession("immersive-ar", {
      requiredFeatures: ["plane-detection", "dom-overlay"],
      domOverlay: { root: overlayRoot },
    });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    if (name === "NotSupportedError") {
      throw new ArUnsupportedError(
        "Браузер не предоставляет определение поверхностей (WebXR Plane Detection). В Chrome для Android его можно включить флагом «WebXR Plane Detection» или «WebXR Incubations» в chrome://flags.",
      );
    }
    if (name === "SecurityError") throw new ArUnsupportedError("Браузер запретил AR-сессию. Откройте страницу по https и нажмите кнопку ещё раз.");
    throw e;
  }

  // Некоторые реализации могут не вернуть ошибку, но и не включить функцию — проверяем явно
  if (session.enabledFeatures && !session.enabledFeatures.includes("plane-detection")) {
    await session.end().catch(() => undefined);
    throw new ArUnsupportedError("Браузер не включил определение поверхностей (plane-detection).");
  }

  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { xrCompatible: true, alpha: true }) as WebGLRenderingContext | null;
  if (!gl) {
    await session.end().catch(() => undefined);
    throw new ArUnsupportedError("WebGL недоступен — AR-сессию нельзя отрисовать.");
  }
  const layer = new XRWebGLLayer(session, gl);
  session.updateRenderState({ baseLayer: layer });
  const refSpace = await session.requestReferenceSpace("local");

  // Нажатия по DOM-оверлею не должны превращаться в XR-события select
  const stopSelect = (e: Event) => e.preventDefault();
  overlayRoot.addEventListener("beforexrselect", stopSelect);

  let ended = false;
  session.addEventListener("end", () => {
    ended = true;
    overlayRoot.removeEventListener("beforexrselect", stopSelect);
    onEnd();
  });

  const onFrame = (_t: number, frame: XRFrameLike) => {
    if (ended) return;
    session.requestAnimationFrame(onFrame);
    // Камеру композитит браузер; слой WebGL прозрачный
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const viewer = frame.getViewerPose(refSpace);
    if (!viewer) {
      onResult({ status: "searching" });
      return;
    }
    const planes: PlaneInput[] = [];
    for (const plane of frame.detectedPlanes ?? []) {
      const pose = frame.getPose(plane.planeSpace, refSpace);
      if (pose) planes.push({ matrix: pose.transform.matrix, polygon: plane.polygon, orientation: plane.orientation });
    }
    onResult(evaluateSurface(viewer.transform.matrix, planes, options));
  };
  session.requestAnimationFrame(onFrame);

  return {
    end: async () => {
      if (!ended) await session.end().catch(() => undefined);
    },
  };
}

export class ArUnsupportedError extends Error {}
