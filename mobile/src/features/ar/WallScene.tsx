import {
  ViroARScene,
  ViroARTrackingReasonConstants,
  type ViroAnchor,
  type ViroCameraARHitTest,
  ViroMaterials,
  ViroTrackingStateConstants,
  type ViroTrackingReason,
  type ViroTrackingState,
} from "@reactvision/react-viro";
import { useEffect, useEffectEvent, useMemo, useRef } from "react";
import { Flyer, type FlyerHandle } from "./Flyer";
import { type CameraSample, initialMotion, isStill, type MotionState, nextMotion } from "./motion";
import { type HitResult, initialPlacement, nextPlacement, type PlacementState, type TrackingIssue, type Vec3 } from "./placement";
import { flyerTarget, initialStabilizer, nextStabilizer, poseChanged, type StabilizerState } from "./stabilizer";

export { FLYER_HEIGHT, FLYER_WIDTH } from "./Flyer";

/** Viro молчит, пока камера почти неподвижна: после такой паузы запрашиваем hit-test сами */
const SILENCE_MS = 80;
const POLL_TICK_MS = 60;
/** Ответ на запрос мог не прийти (сцена пересоздаётся) — через это время пробуем снова */
const POLL_TIMEOUT_MS = 1000;
/** Если данных hit-test нет дольше этого, прежний результат больше не считается действительным */
const STALE_MS = 1200;
/** Интерфейс поверх камеры обновляем ~10 раз в секунду (смена статуса — сразу) */
const UI_MS = 100;
/** Без данных камеры листовка остаётся на прежнем месте (красной) столько, потом плавно гаснет */
const KEEP_POSE_MS = 1500;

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
  /** Обновления состояния размещения для интерфейса поверх камеры (≈10 раз в секунду, смена статуса — сразу) */
  onPlacement: (s: PlacementState) => void;
  /** Доступ к снимку AR-вида (камера + листовка) */
  onScreenshotReady: (take: TakeScreenshot) => void;
  /** Доступ к повторной проверке: запрашивает свежую позу камеры (и hit-test) и возвращает состояние после неё */
  onVerifyReady: (verify: () => Promise<PlacementState>) => void;
  /** Листовка есть в сцене (true) или данных камеры ещё нет и листовки в сцене нет (false) */
  onFlyerVisible?: (visible: boolean) => void;
}

ViroMaterials.createMaterials({
  tezPaper: { diffuseColor: "#ffffff", lightingModel: "Constant" },
  tezOk: { diffuseColor: "#22c55e", lightingModel: "Constant" },
  tezBad: { diffuseColor: "#ef4444", lightingModel: "Constant" },
});

interface SceneProps {
  arSceneNavigator: { viroAppProps: { bridge: WallSceneBridge; allowed: boolean }; takeScreenshot: TakeScreenshot };
}

type CameraPose = Pick<CameraSample, "position" | "forward" | "up">;

/**
 * AR-сцена: вертикальные плоскости и hit-test из центра камеры — только чтобы поставить листовку на стену,
 * если она найдена. Для разрешения размещения стена не нужна.
 *
 * Каждый кадр с данными (событие Viro или собственный запрос, пока Viro молчит):
 * 1. поза камеры → motion.ts: движется телефон или неподвижен;
 * 2. неподвижность → placement.ts: можно ли размещать (зелёный) или нет (красный);
 * 3. точка на стене или перед камерой → stabilizer.ts: сглаженная поза листовки (при зелёном — зафиксирована).
 * allowed — остальные условия размещения (GPS): без них подсветка остаётся красной.
 */
export function WallScene(props: SceneProps) {
  const nav = props.arSceneNavigator;
  const { bridge, allowed } = nav.viroAppProps;
  const state = useRef<PlacementState>(initialPlacement);
  const motion = useRef<MotionState>(initialMotion);
  const stab = useRef<StabilizerState>(initialStabilizer);
  const lastPoseAt = useRef(0);
  /** Поза, последней отправленная в узел листовки */
  const shownPose = useRef<StabilizerState["pose"]>(null);
  const flyerShown = useRef(false);
  const flyer = useRef<FlyerHandle>(null);
  const allowedRef = useRef(allowed);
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

  const paint = () => flyer.current?.setGreen(state.current.status === "ready" && allowedRef.current);

  useEffect(() => {
    allowedRef.current = allowed;
    paint();
  });

  const push = (next: PlacementState, force = false) => {
    const prevStatus = state.current.status;
    state.current = next;
    const now = Date.now();
    const changed = force || next.status !== prevStatus;
    if (next.status !== prevStatus) paint();
    // Hit-test может приходить каждый кадр — ограничиваем частоту обновлений интерфейса, но не смену статуса
    if (changed || now - lastEmit.current >= UI_MS) {
      lastEmit.current = now;
      bridge.onPlacement(next);
    }
  };

  /**
   * Листовка: новая цель при свежем кадре (на стене или перед камерой); без данных — стоит на месте, потом гаснет.
   * Пока размещение подтверждено (зелёный), поза зафиксирована: снимок получает именно её.
   */
  const moveFlyer = (now: number) => {
    const s = state.current;
    if (s.seenAt === now && s.aim && s.wallYaw !== null) {
      if (s.status !== "ready" || !stab.current.pose) stab.current = nextStabilizer(stab.current, flyerTarget(s.aim, s.wallYaw), now);
      lastPoseAt.current = now;
    } else if (stab.current.pose && now - lastPoseAt.current > KEEP_POSE_MS) {
      stab.current = initialStabilizer;
    }
    const pose = stab.current.pose;
    if (poseChanged(shownPose.current, pose)) {
      shownPose.current = pose;
      flyer.current?.setPose(pose);
    }
    if (flyerShown.current !== !!pose) {
      flyerShown.current = !!pose;
      bridge.onFlyerVisible?.(!!pose);
    }
  };

  const onTrackingUpdated = (s: ViroTrackingState, reason: ViroTrackingReason) => {
    tracking.current = s === ViroTrackingStateConstants.TRACKING_NORMAL;
    if (!tracking.current) {
      // Без трекинга прежние замеры камеры недостоверны: неподвижность нужно доказать заново
      motion.current = initialMotion;
      push(nextPlacement(state.current, { now: Date.now(), trackingNormal: false, hasVerticalPlane: false, cameraPosition: null, hits: null, trackingIssue: ISSUES[reason] ?? null }), true);
    }
  };

  const applyHits = (camera: CameraPose | null, hits: HitResult[], force = false) => {
    const now = Date.now();
    lastHitTest.current = now;
    if (camera) motion.current = nextMotion(motion.current, { t: now, ...camera });
    push(
      nextPlacement(state.current, {
        now,
        trackingNormal: tracking.current,
        hasVerticalPlane: verticalAnchors.current.size > 0,
        cameraPosition: camera?.position ?? null,
        cameraForward: camera?.forward ?? null,
        hits,
        cameraStill: isStill(motion.current, now),
      }),
      force,
    );
    moveFlyer(now);
  };

  const cameraOf = (c: { position?: unknown; forward?: unknown; up?: unknown } | undefined): CameraPose | null =>
    c ? { position: c.position as Vec3, forward: c.forward as Vec3, up: c.up as Vec3 } : null;

  const onHitTest = (e: ViroCameraARHitTest) => applyHits(cameraOf(e.cameraOrientation), (e.hitTestResults ?? []) as unknown as HitResult[]);

  // Viro присылает onCameraARHitTest, только если за кадр камера сдвинулась больше чем на 1 мм или 0,16°.
  // Когда телефон держат ровно, выполняем такой же настоящий hit-test по направлению камеры сами:
  // это же даёт замеры позы камеры для проверки неподвижности.
  const poll = useEffectEvent(async (isActive: () => boolean) => {
    const view = scene.current;
    if (!view || !tracking.current) return;
    const startedAt = Date.now();
    const camera = await view.getCameraOrientationAsync();
    const hits = await view.performARHitTestWithRay(camera.forward as Vec3);
    // Пока ждали ответ, сцена закрылась или пришли более свежие данные от Viro
    if (!isActive() || lastHitTest.current > startedAt) return;
    applyHits(cameraOf(camera), (hits ?? []) as HitResult[], true);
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

  /** Проверки по времени, когда новых данных нет */
  const tick = useEffectEvent((now: number) => {
    if (now - lastHitTest.current > STALE_MS && tracking.current && state.current.distance !== null) {
      push(nextPlacement(state.current, { now, trackingNormal: true, hasVerticalPlane: false, cameraPosition: null, hits: null }));
    }
    // Замеры камеры перестали приходить — неподвижность больше не подтверждена
    if (state.current.status === "ready" && !isStill(motion.current, now)) {
      push({ ...state.current, status: "confirming", okSince: null, cameraStill: false });
    }
    if (stab.current.pose) moveFlyer(now);
  });

  useEffect(() => {
    let active = true;
    let busySince: number | null = null;
    const timer = setInterval(() => {
      const now = Date.now();
      tick(now);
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
      {/* Листовка в координатах мира, на стене (не ребёнок камеры — см. stabilizer.ts) */}
      <Flyer ref={flyer} contentMaterial={contentMaterial} title={bridge.title} />
    </ViroARScene>
  );
}
