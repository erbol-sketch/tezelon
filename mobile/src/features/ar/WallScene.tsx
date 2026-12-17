import {
  ViroARCamera,
  ViroARScene,
  ViroARTrackingReasonConstants,
  type ViroAnchor,
  type ViroCameraARHitTest,
  ViroMaterials,
  ViroNode,
  ViroQuad,
  ViroText,
  ViroTrackingStateConstants,
  type ViroTrackingReason,
  type ViroTrackingState,
} from "@reactvision/react-viro";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { type HitResult, initialPlacement, nextPlacement, type PlacementState, type TrackingIssue, type Vec3 } from "./placement";

/** Единый размер листовки для всех пользователей: A3, 30 × 42 см. */
export const FLYER_WIDTH = 0.3;
export const FLYER_HEIGHT = 0.42;
const BORDER = 0.012;
/** Листовка закреплена перед камерой на этом расстоянии, м: занимает около 40 % высоты экрана */
const FLYER_DEPTH = 0.85;

/** Viro молчит, пока камера почти неподвижна: после такой паузы запрашиваем hit-test сами */
const SILENCE_MS = 80;
const POLL_TICK_MS = 60;
/** Ответ на запрос мог не прийти (сцена пересоздаётся) — через это время пробуем снова */
const POLL_TIMEOUT_MS = 1000;
/** Если данных hit-test нет дольше этого, прежний результат больше не считается действительным */
const STALE_MS = 1200;
/** Интерфейс поверх камеры обновляем ~10 раз в секунду */
const UI_MS = 100;

const ISSUES: Partial<Record<ViroTrackingReason, TrackingIssue>> = {
  [ViroARTrackingReasonConstants.TRACKING_REASON_EXCESSIVE_MOTION]: "motion",
  [ViroARTrackingReasonConstants.TRACKING_REASON_INSUFFICIENT_FEATURES]: "features",
  [ViroARTrackingReasonConstants.TRACKING_REASON_INSUFFICIENT_LIGHT]: "light",
};

export type TakeScreenshot = (fileName: string, saveToCameraRoll: boolean) => Promise<{ success: boolean; url?: string; errorCode?: number }>;

export interface WallSceneBridge {
  /** Изображение объявления (формат «Фото»), file:// */
  contentUri?: string;
  title: string;
  /** Обновления состояния размещения для интерфейса поверх камеры (≈10 раз в секунду) */
  onPlacement: (s: PlacementState) => void;
  /** Доступ к снимку AR-вида (камера + листовка) */
  onScreenshotReady: (take: TakeScreenshot) => void;
  /** Доступ к повторной проверке: выполняет новый hit-test и возвращает состояние после него */
  onVerifyReady: (verify: () => Promise<PlacementState>) => void;
}

ViroMaterials.createMaterials({
  tezPaper: { diffuseColor: "#ffffff", lightingModel: "Constant" },
  tezOk: { diffuseColor: "#22c55e", lightingModel: "Constant" },
  tezBad: { diffuseColor: "#ef4444", lightingModel: "Constant" },
});

interface SceneProps {
  arSceneNavigator: { viroAppProps: { bridge: WallSceneBridge; allowed: boolean }; takeScreenshot: TakeScreenshot };
}

/**
 * AR-сцена: только вертикальные плоскости, hit-test из центра камеры.
 * Листовка прикреплена к камере, поэтому всегда стоит в центре экрана и попадает в снимок; hit-test определяет
 * только цвет рамки. allowed — остальные условия размещения (GPS): без них рамка остаётся красной.
 */
export function WallScene(props: SceneProps) {
  const nav = props.arSceneNavigator;
  const { bridge, allowed } = nav.viroAppProps;
  const [ready, setReady] = useState(false);
  const state = useRef<PlacementState>(initialPlacement);
  const tracking = useRef(false);
  const verticalAnchors = useRef(new Set<string>());
  const lastEmit = useRef(0);
  const scene = useRef<ViroARScene>(null);
  const lastHitTest = useRef(0);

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
    const changed = force || next.status !== prevStatus;
    if (changed) setReady(next.status === "ready");
    // Hit-test может приходить каждый кадр — ограничиваем частоту обновлений интерфейса
    if (changed || now - lastEmit.current >= UI_MS) {
      lastEmit.current = now;
      bridge.onPlacement(next);
    }
  };

  const onTrackingUpdated = (s: ViroTrackingState, reason: ViroTrackingReason) => {
    tracking.current = s === ViroTrackingStateConstants.TRACKING_NORMAL;
    if (!tracking.current) {
      push(nextPlacement(state.current, { now: Date.now(), trackingNormal: false, hasVerticalPlane: false, cameraPosition: null, hits: null, trackingIssue: ISSUES[reason] ?? null }), true);
    }
  };

  const applyHits = (cameraPosition: Vec3 | null, hits: HitResult[], force = false) => {
    lastHitTest.current = Date.now();
    push(
      nextPlacement(state.current, {
        now: Date.now(),
        trackingNormal: tracking.current,
        hasVerticalPlane: verticalAnchors.current.size > 0,
        cameraPosition,
        hits,
      }),
      force,
    );
  };

  const onHitTest = (e: ViroCameraARHitTest) =>
    applyHits((e.cameraOrientation?.position as Vec3) ?? null, (e.hitTestResults ?? []) as unknown as HitResult[]);

  // Viro присылает onCameraARHitTest, только если за кадр камера сдвинулась больше чем на 1 мм или 0,16°.
  // Когда телефон держат ровно, выполняем такой же настоящий hit-test по направлению камеры сами.
  const poll = useEffectEvent(async (isActive: () => boolean) => {
    const view = scene.current;
    if (!view || !tracking.current) return;
    const startedAt = Date.now();
    const camera = await view.getCameraOrientationAsync();
    const hits = await view.performARHitTestWithRay(camera.forward as Vec3);
    // Пока ждали ответ, сцена закрылась или пришли более свежие данные от Viro
    if (!isActive() || lastHitTest.current > startedAt) return;
    applyHits(camera.position as Vec3, (hits ?? []) as HitResult[], true);
  });

  const verify = useEffectEvent(async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, POLL_TIMEOUT_MS);
    });
    // Без ответа прежнее попадание устареет, и canCapture съёмку не разрешит
    await Promise.race([poll(() => true).catch(() => undefined), timeout]);
    clearTimeout(timer);
    return state.current;
  });

  useEffect(() => {
    bridge.onVerifyReady(() => verify());
  }, [bridge]);

  const expire = useEffectEvent(() => {
    if (tracking.current && state.current.distance !== null) {
      push(nextPlacement(state.current, { now: Date.now(), trackingNormal: true, hasVerticalPlane: false, cameraPosition: null, hits: null }));
    }
  });

  useEffect(() => {
    let active = true;
    let busySince: number | null = null;
    const timer = setInterval(() => {
      const now = Date.now();
      if (now - lastHitTest.current > STALE_MS) expire();
      if (now - lastHitTest.current < SILENCE_MS || (busySince !== null && now - busySince < POLL_TIMEOUT_MS)) return;
      busySince = now;
      // Ответ, пришедший после таймаута, не применяем: он уже не описывает текущий кадр
      poll(() => active && busySince === now)
        .catch(() => undefined)
        .finally(() => {
          if (busySince === now) busySince = null;
        });
    }, POLL_TICK_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const onAnchor = (a: ViroAnchor) => {
    if (a?.type === "plane" && a.alignment === "Vertical") verticalAnchors.current.add(a.anchorId);
  };
  const onAnchorRemoved = (a?: ViroAnchor) => {
    if (a?.anchorId) verticalAnchors.current.delete(a.anchorId);
  };

  const outline = ready && allowed ? "tezOk" : "tezBad";
  const w = FLYER_WIDTH;
  const h = FLYER_HEIGHT;

  return (
    <ViroARScene
      ref={scene}
      anchorDetectionTypes={["planesVertical"]}
      onTrackingUpdated={onTrackingUpdated}
      onCameraARHitTest={onHitTest}
      onAnchorFound={onAnchor}
      onAnchorUpdated={onAnchor}
      onAnchorRemoved={onAnchorRemoved}
    >
      {/* Дети ViroARCamera живут в координатах камеры: −Z — вперёд, центр экрана — [0, 0] */}
      <ViroARCamera>
        <ViroNode position={[0, 0, -FLYER_DEPTH]}>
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
      </ViroARCamera>
    </ViroARScene>
  );
}
