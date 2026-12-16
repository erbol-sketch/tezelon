import {
  ViroARScene,
  type ViroAnchor,
  type ViroCameraARHitTest,
  ViroMaterials,
  ViroNode,
  ViroQuad,
  ViroText,
  ViroTrackingStateConstants,
  type ViroTrackingState,
} from "@reactvision/react-viro";
import { useEffect, useMemo, useRef, useState } from "react";
import { initialPlacement, nextPlacement, type PlacementState, type Vec3 } from "./placement";

/** Единый размер листовки для всех пользователей: A3, 30 × 42 см. */
export const FLYER_WIDTH = 0.3;
export const FLYER_HEIGHT = 0.42;
const BORDER = 0.012;

export type TakeScreenshot = (fileName: string, saveToCameraRoll: boolean) => Promise<{ success: boolean; url?: string; errorCode?: number }>;

export interface WallSceneBridge {
  /** Изображение объявления (фото / граффити), file:// */
  contentUri?: string;
  title: string;
  /** Обновления состояния размещения для интерфейса поверх камеры (≈10 раз в секунду) */
  onPlacement: (s: PlacementState) => void;
  /** Доступ к снимку AR-вида (камера + листовка) */
  onScreenshotReady: (take: TakeScreenshot) => void;
}

ViroMaterials.createMaterials({
  tezPaper: { diffuseColor: "#ffffff", lightingModel: "Constant" },
  tezOk: { diffuseColor: "#22c55e", lightingModel: "Constant" },
  tezBad: { diffuseColor: "#ef4444", lightingModel: "Constant" },
});

interface SceneProps {
  arSceneNavigator: { viroAppProps: { bridge: WallSceneBridge }; takeScreenshot: TakeScreenshot };
}

/**
 * AR-сцена: только вертикальные плоскости, hit-test из центра камеры в каждом кадре,
 * листовка автоматически ставится на найденную стену и повёрнута по её плоскости.
 */
export function WallScene(props: SceneProps) {
  const nav = props.arSceneNavigator;
  const bridge = nav.viroAppProps.bridge;
  const [placement, setPlacement] = useState<PlacementState>(initialPlacement);
  const state = useRef<PlacementState>(initialPlacement);
  const tracking = useRef(false);
  const verticalAnchors = useRef(new Set<string>());
  const lastEmit = useRef(0);

  useEffect(() => {
    bridge.onScreenshotReady(nav.takeScreenshot);
  }, [bridge, nav]);

  // Материал с изображением объявления создаётся под конкретный файл
  const contentMaterial = useMemo(() => {
    if (!bridge.contentUri) return null;
    ViroMaterials.createMaterials({ tezContent: { diffuseTexture: { uri: bridge.contentUri }, lightingModel: "Constant" } });
    return "tezContent";
  }, [bridge.contentUri]);

  const push = (next: PlacementState, force = false) => {
    const prevStatus = state.current.status;
    state.current = next;
    const now = Date.now();
    // Обновление React-состояния не чаще ~10 раз в секунду (hit-test приходит каждый кадр)
    if (force || now - lastEmit.current > 100 || next.status !== prevStatus) {
      lastEmit.current = now;
      setPlacement(next);
      bridge.onPlacement(next);
    }
  };

  const onTrackingUpdated = (s: ViroTrackingState) => {
    tracking.current = s === ViroTrackingStateConstants.TRACKING_NORMAL;
    if (!tracking.current) {
      push(nextPlacement(state.current, { now: Date.now(), trackingNormal: false, hasVerticalPlane: false, cameraPosition: null, hits: null }), true);
    }
  };

  const onHitTest = (e: ViroCameraARHitTest) => {
    push(
      nextPlacement(state.current, {
        now: Date.now(),
        trackingNormal: tracking.current,
        hasVerticalPlane: verticalAnchors.current.size > 0,
        cameraPosition: (e.cameraOrientation?.position as Vec3) ?? null,
        hits: (e.hitTestResults ?? []) as unknown as Parameters<typeof nextPlacement>[1]["hits"],
      }),
    );
  };

  const onAnchor = (a: ViroAnchor) => {
    if (a?.type === "plane" && a.alignment === "Vertical") verticalAnchors.current.add(a.anchorId);
  };
  const onAnchorRemoved = (a?: ViroAnchor) => {
    if (a?.anchorId) verticalAnchors.current.delete(a.anchorId);
  };

  const ok = placement.status === "ready";
  const outline = ok ? "tezOk" : "tezBad";
  const pose = placement.pose;
  const w = FLYER_WIDTH;
  const h = FLYER_HEIGHT;

  return (
    <ViroARScene
      anchorDetectionTypes={["planesVertical"]}
      onTrackingUpdated={onTrackingUpdated}
      onCameraARHitTest={onHitTest}
      onAnchorFound={onAnchor}
      onAnchorUpdated={onAnchor}
      onAnchorRemoved={onAnchorRemoved}
    >
      {pose && (
        <ViroNode position={pose.position} rotation={pose.rotation}>
          {/* Локальная ось Y плоскости — нормаль стены; поворот −90° по X кладёт листовку на стену */}
          <ViroNode rotation={[-90, 0, 0]} position={[0, 0.002, 0]}>
            <ViroQuad width={w} height={h} materials={[contentMaterial ?? "tezPaper"]} />
            {!contentMaterial && (
              <ViroText
                text={bridge.title}
                width={w - 0.04}
                height={h - 0.08}
                position={[0, 0, 0.002]}
                textClipMode="ClipToBounds"
                style={{ fontSize: 14, color: "#1b211f", textAlign: "center", textAlignVertical: "center" }}
              />
            )}
            {/* Контур: четыре тонкие полосы чуть перед листовкой */}
            <ViroQuad width={w + BORDER * 2} height={BORDER} position={[0, h / 2 + BORDER / 2, 0.003]} materials={[outline]} />
            <ViroQuad width={w + BORDER * 2} height={BORDER} position={[0, -h / 2 - BORDER / 2, 0.003]} materials={[outline]} />
            <ViroQuad width={BORDER} height={h} position={[-w / 2 - BORDER / 2, 0, 0.003]} materials={[outline]} />
            <ViroQuad width={BORDER} height={h} position={[w / 2 + BORDER / 2, 0, 0.003]} materials={[outline]} />
          </ViroNode>
        </ViroNode>
      )}
    </ViroARScene>
  );
}
