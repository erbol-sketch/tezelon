import { ViroNode, ViroQuad, ViroText } from "@reactvision/react-viro";
import { memo, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { stepGlow, stepPresence } from "./indicator";
import type { FlyerPose } from "./stabilizer";

/** Единый размер листовки для всех пользователей: A3, 30 × 42 см. */
export const FLYER_WIDTH = 0.3;
export const FLYER_HEIGHT = 0.42;
const BORDER = 0.012;
/** Полупрозрачное свечение вокруг листовки: цвет виден и на пёстрой стене */
const HALO = 0.03;
const HALO_OPACITY = 0.4;

export interface FlyerHandle {
  /** Поза на стене в координатах мира; null — убрать листовку (плавно) */
  setPose: (pose: FlyerPose | null) => void;
  /** true — зелёная подсветка, false — красная (плавно) */
  setGreen: (green: boolean) => void;
}

interface Props {
  ref?: Ref<FlyerHandle>;
  contentMaterial: string | null;
  title: string;
}

/**
 * Листовка в координатах мира. Узел не привязан к камере: рендер рисует его с позой камеры текущего кадра,
 * поэтому листовка стоит на стене без отставания. Из JS меняется только её поза (уже сглаженная) и подсветка.
 *
 * Состояние живёт здесь, а не в сцене: обновления позы (до ~30 раз в секунду при движении) перерисовывают
 * только этот узел, а содержимое (FlyerBody) — лишь пока идёт анимация цвета.
 */
export function Flyer({ ref, contentMaterial, title }: Props) {
  const [pose, setPoseState] = useState<FlyerPose | null>(null);
  const [glow, setGlow] = useState(0);
  const [presence, setPresence] = useState(0);
  const target = useRef({ green: false, shown: false });
  const values = useRef({ glow: 0, presence: 0 });
  const frame = useRef<number | null>(null);
  const lastStep = useRef(0);

  const animate = () => {
    if (frame.current !== null) return;
    lastStep.current = Date.now();
    const tick = () => {
      const now = Date.now();
      const dt = Math.min(64, now - lastStep.current);
      lastStep.current = now;
      const v = values.current;
      const g = stepGlow(v.glow, target.current.green, dt);
      const p = stepPresence(v.presence, target.current.shown, dt);
      if (g !== v.glow) setGlow(g);
      if (p !== v.presence) setPresence(p);
      values.current = { glow: g, presence: p };
      const done = g === (target.current.green ? 1 : 0) && p === (target.current.shown ? 1 : 0);
      frame.current = done ? null : requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  useImperativeHandle(ref, () => ({
    setPose: (p) => {
      // Пока листовка гаснет, она остаётся на прежнем месте
      if (p) setPoseState(p);
      if (target.current.shown !== !!p) {
        target.current.shown = !!p;
        animate();
      }
    },
    setGreen: (green) => {
      if (target.current.green === green) return;
      target.current.green = green;
      animate();
    },
  }));

  if (!pose || presence <= 0) return null;
  return (
    <ViroNode position={pose.position} rotation={[0, pose.yaw, 0]} opacity={presence}>
      <FlyerBody contentMaterial={contentMaterial} title={title} glow={glow} />
    </ViroNode>
  );
}

const Border = memo(function Border({ material, z }: { material: string; z: number }) {
  const w = FLYER_WIDTH;
  const h = FLYER_HEIGHT;
  return (
    <>
      <ViroQuad width={w + BORDER * 2} height={BORDER} position={[0, h / 2 + BORDER / 2, z]} materials={[material]} />
      <ViroQuad width={w + BORDER * 2} height={BORDER} position={[0, -h / 2 - BORDER / 2, z]} materials={[material]} />
      <ViroQuad width={BORDER} height={h} position={[-w / 2 - BORDER / 2, 0, z]} materials={[material]} />
      <ViroQuad width={BORDER} height={h} position={[w / 2 + BORDER / 2, 0, z]} materials={[material]} />
    </>
  );
});

/** Лицевая сторона — локальная ось +Z (к камере). Слои по глубине: свечение, листовка, текст, контур. */
const FlyerBody = memo(function FlyerBody({ contentMaterial, title, glow }: { contentMaterial: string | null; title: string; glow: number }) {
  const w = FLYER_WIDTH;
  const h = FLYER_HEIGHT;
  return (
    <>
      {/* Свечение позади листовки: красное и зелёное плавно сменяют друг друга, без смешения цветов */}
      {glow < 1 && <ViroQuad width={w + HALO * 2} height={h + HALO * 2} position={[0, 0, -0.002]} materials={["tezBad"]} opacity={HALO_OPACITY * (1 - glow)} />}
      {glow > 0 && <ViroQuad width={w + HALO * 2} height={h + HALO * 2} position={[0, 0, -0.0015]} materials={["tezOk"]} opacity={HALO_OPACITY * glow} />}
      <ViroQuad width={w} height={h} materials={[contentMaterial ?? "tezPaper"]} />
      {!contentMaterial && (
        <ViroText
          text={title}
          width={w - 0.04}
          height={h - 0.08}
          position={[0, 0, 0.002]}
          textClipMode="ClipToBounds"
          style={{ fontSize: 14, color: "#1b211f", textAlign: "center", textAlignVertical: "center" }}
        />
      )}
      {/* Контур: красный снизу непрозрачный, зелёный поверх проявляется — переход без мигания */}
      <Border material="tezBad" z={0.003} />
      {glow > 0 && (
        <ViroNode opacity={glow}>
          <Border material="tezOk" z={0.0035} />
        </ViroNode>
      )}
    </>
  );
});
