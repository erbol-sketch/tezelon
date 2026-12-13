"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert } from "@/components/ui/States";
import { ApiError } from "@/lib/api/client";
import { errorMessage, presenceReasons } from "@/lib/api/errors";
import type { SurfaceResult, SurfaceStatus } from "@/lib/ar/surface";
import { ArUnsupportedError, checkArSupport, startSurfaceCheck, type ArSupport, type SurfaceCheckHandle } from "@/lib/ar/webxr";
import { CameraError, grabCameraFrame, openRearCamera } from "@/lib/camera";
import { cn } from "@/lib/cn";
import { AR_MAX_DISTANCE_METERS, AR_MIN_FACING, FLYER_SIZE_METERS, GROUP_MAX_GPS_ACCURACY_METERS } from "@/lib/config";
import { AD_TYPE_LABEL } from "@/lib/format";
import { GeoError, getPosition } from "@/lib/geolocation";
import { createAdvertisement } from "@/services/advertisements.service";
import { uploadCapture } from "@/services/publication.service";
import type { AdType, Advertisement, PublicationSession } from "@/types/domain";

/** Данные объявления, заполненные на шаге «Объявление» (изображение уже загружено в сессию). */
export interface AdDraft {
  type: AdType;
  categoryId: string;
  categoryName: string;
  title: string;
  description?: string;
  durationDays?: number;
  /** Локальный предпросмотр изображения объявления (object URL). */
  imageUrl?: string;
}

const SURFACE = { width: FLYER_SIZE_METERS.width, height: FLYER_SIZE_METERS.height };
const OPTIONS = { flyerWidth: SURFACE.width, flyerHeight: SURFACE.height, maxDistance: AR_MAX_DISTANCE_METERS, minFacing: AR_MIN_FACING };
/** «Подходит» должно держаться это время подряд — защита от мигания на границе, а не имитация. */
const STABLE_MS = 300;
const cm = (m: number) => String(Math.round(m * 1000) / 10).replace(".", ",");

function statusText(r: SurfaceResult): string {
  const d = r.distance !== undefined ? r.distance.toFixed(1).replace(".", ",") : "";
  const map: Record<SurfaceStatus, string> = {
    searching: "Поверхность не обнаружена. Наведите центр экрана на стену или столб и медленно поводите телефоном.",
    not_vertical: "Это горизонтальная поверхность. Нужна стена или столб.",
    oblique: "Встаньте напротив поверхности — камера смотрит слишком сбоку.",
    too_far: `Подойдите ближе: до поверхности ${d} м, нужно не дальше ${String(AR_MAX_DISTANCE_METERS).replace(".", ",")} м.`,
    too_small: `Распознанная поверхность меньше листовки (${cm(SURFACE.width)}×${cm(SURFACE.height)} см). Поводите камерой по поверхности или выберите другую.`,
    off_center: "Листовка выходит за край поверхности — сместите центр экрана.",
    ok: "Поверхность подходит",
  };
  return map[r.status];
}

type Phase = "preview" | "ar" | "placing";

export function PlacementStep({
  session,
  draft,
  onCreated,
  onBack,
  onRestart,
}: {
  session: PublicationSession;
  draft: AdDraft;
  onCreated: (ad: Advertisement) => void;
  onBack: () => void;
  onRestart: () => void;
}) {
  const [support, setSupport] = useState<ArSupport | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [verified, setVerified] = useState(session.status === "verified");
  const [phase, setPhase] = useState<Phase>("preview");
  const phaseRef = useRef<Phase>("preview");
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  useEffect(() => {
    let active = true;
    checkArSupport().then((s) => active && setSupport(s));
    return () => {
      active = false;
    };
  }, []);

  // ── Превью с камеры (вне AR-сессии): реальное изображение и листовка по центру ──
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  useEffect(() => {
    if (phase !== "preview") return;
    let active = true;
    openRearCamera().then(
      (stream) => {
        if (!active) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setCameraError(null);
      },
      (e: unknown) => active && setCameraError(e instanceof CameraError ? e.message : "Камера недоступна."),
    );
    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [phase, cameraAttempt]);

  // ── AR-проверка поверхности ──
  const overlayRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<SurfaceCheckHandle | null>(null);
  const [surface, setSurface] = useState<SurfaceResult>({ status: "searching" });
  const [ready, setReady] = useState(false);
  const [arError, setArError] = useState<string | null>(null);
  const live = useRef({ status: "searching" as SurfaceStatus, distance: -1, okSince: 0, ready: false });

  useEffect(() => () => void handleRef.current?.end(), []);

  const onResult = (r: SurfaceResult) => {
    const s = live.current;
    const now = performance.now();
    if (r.status === "ok" && s.status !== "ok") s.okSince = now;
    const isReady = r.status === "ok" && now - s.okSince >= STABLE_MS;
    // Состояние обновляем только при изменении (не каждый кадр); расстояние — с шагом 10 см
    const dist = r.distance !== undefined ? Math.round(r.distance * 10) : -1;
    if (r.status !== s.status || dist !== s.distance) setSurface(r);
    if (isReady !== s.ready) setReady(isReady);
    s.status = r.status;
    s.distance = dist;
    s.ready = isReady;
  };

  const startAr = () => {
    if (!overlayRef.current) return;
    setArError(null);
    setError(null);
    // AR-сессии нужна камера: освобождаем превью до запроса сессии
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    live.current = { status: "searching", distance: -1, okSince: 0, ready: false };
    setSurface({ status: "searching" });
    setReady(false);
    go("ar");
    // Вызывается синхронно в обработчике нажатия — requestSession требует жеста пользователя
    startSurfaceCheck(overlayRef.current, OPTIONS, onResult, () => {
      handleRef.current = null;
      if (phaseRef.current === "ar") go("preview");
    }).then(
      (h) => {
        handleRef.current = h;
      },
      (e: unknown) => {
        go("preview");
        setArError(e instanceof ArUnsupportedError ? e.message : `Не удалось запустить AR: ${e instanceof Error ? e.message : "неизвестная ошибка"}.`);
      },
    );
  };

  // ── Размещение: снимок + GPS (проверка присутствия backend) → создание объявления ──

  const submit = async () => {
    go("placing");
    setError(null);
    try {
      if (!verified) {
        const image = await grabCameraFrame();
        // Координаты и время — в момент снимка; для группы именно эта точка определяет группу
        const pos = await getPosition();
        setAccuracy(pos.coords.accuracy);
        const result = await uploadCapture(session._id, image, {
          capturedAt: new Date().toISOString(),
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        if (result.sessionStatus !== "verified") throw new Error("Снимок не подтвердил присутствие на месте.");
        setVerified(true);
      }
      const ad = await createAdvertisement({
        publicationSessionId: session._id,
        type: draft.type,
        categoryId: draft.categoryId,
        title: draft.title,
        description: draft.description,
        durationDays: draft.durationDays,
      });
      onCreated(ad);
    } catch (e) {
      setError(e);
      go("preview");
    }
  };

  const place = async () => {
    if (!ready) return;
    go("placing");
    await handleRef.current?.end();
    await submit();
  };

  const reasons = presenceReasons(error);
  const code = error instanceof ApiError ? error.code : undefined;
  const expired = error instanceof Error && /expired|no longer valid/i.test(error.message);
  const canRestart = expired || code === "GROUP_FULL" || code === "LOCATION_UNAVAILABLE";
  // Снимок уже принят — повторяем только отправку (например, GROUP_BUSY), без повторной AR-проверки
  const canResend = error != null && verified && !canRestart;

  const frame: Tone = phase === "ar" ? (ready ? "ok" : "bad") : "bad";

  return (
    <section className="rounded-card border border-ink-200 bg-white p-5 shadow-card sm:p-6">
      <h2 className="mb-1 text-lg font-extrabold">Разместите листовку</h2>
      <p className="mb-4 text-sm text-ink-500">
        Наведите камеру на стену или столб: поверхность должна быть не меньше листовки ({cm(SURFACE.width)}×{cm(SURFACE.height)} см), а вы — не дальше{" "}
        {String(AR_MAX_DISTANCE_METERS).replace(".", ",")} м от неё. Рамка станет зелёной, когда поверхность подойдёт.
      </p>

      {/* Превью камеры с листовкой */}
      <div className="relative grid aspect-[3/4] max-h-[70vh] w-full place-items-center overflow-hidden rounded-card bg-ink-900 sm:aspect-[4/3]">
        <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover" />
        {cameraError && <p className="absolute inset-x-4 top-4 rounded-control bg-ink-900/80 p-3 text-center text-sm text-white">{cameraError}</p>}
        <Flyer draft={draft} tone={frame} className="relative w-[52%] max-w-[260px]" />
        <span className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap">
          <Badge tone="dark">{phase === "placing" ? "Размещаем…" : "Поверхность не проверена"}</Badge>
        </span>
      </div>
      {cameraError && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setCameraAttempt((n) => n + 1)}>
          Включить камеру
        </Button>
      )}

      {/* Поддержка AR */}
      <div className="mt-4 space-y-3">
        {support === null && <p className="text-sm text-ink-500">Проверяем поддержку AR…</p>}
        {support && !support.supported && (
          <Alert>
            <b>Проверка поверхности на этом устройстве не поддерживается.</b> {support.reason} Без проверки поверхности разместить листовку нельзя.
          </Alert>
        )}
        {arError && (
          <Alert>
            <b>Проверка поверхности недоступна.</b> {arError}
          </Alert>
        )}
        {error != null && (
          <Alert>
            {error instanceof GeoError || error instanceof CameraError ? error.message : errorMessage(error)}
            {reasons.length > 0 && <span className="mt-1 block">Причина: {reasons.join("; ")}.</span>}
            {accuracy !== null && reasons.length > 0 && (
              <span className="mt-1 block">
                Точность при снимке: ±{Math.round(accuracy)} м (нужно не хуже {GROUP_MAX_GPS_ACCURACY_METERS} м для группы).
              </span>
            )}
            {code === "GROUP_BUSY" && <span className="mt-1 block">Нажмите «Отправить ещё раз».</span>}
            {canRestart && (
              <button type="button" onClick={onRestart} className="mt-1 block font-semibold underline">
                Начать заново
              </button>
            )}
          </Alert>
        )}

        {canResend ? (
          <Button size="lg" className="w-full" onClick={() => void submit()} disabled={phase === "placing"}>
            {phase === "placing" ? "Отправляем…" : "Отправить ещё раз"}
          </Button>
        ) : (
          <Button size="lg" className="w-full" onClick={startAr} disabled={!support?.supported || phase !== "preview" || canRestart}>
            <Icon name="crosshair" size={18} /> {phase === "placing" ? "Размещаем…" : error != null ? "Проверить поверхность снова" : "Проверить поверхность"}
          </Button>
        )}
        <Button size="lg" variant="outline" className="w-full" disabled>
          Разместить — только после проверки поверхности
        </Button>
        <div className="flex flex-wrap justify-between gap-3 text-sm font-semibold">
          <button type="button" onClick={onBack} disabled={phase === "placing"} className="text-brand-700 disabled:opacity-50">
            ← Изменить объявление
          </button>
          <button type="button" onClick={onRestart} disabled={phase === "placing"} className="text-ink-500 hover:text-ink-900 disabled:opacity-50">
            Отменить публикацию
          </button>
        </div>
      </div>

      {/* DOM Overlay AR-сессии: показывается поверх изображения камеры, которое выводит браузер */}
      <div ref={overlayRef} className={phase === "ar" ? "fixed inset-0 z-50 flex flex-col items-center justify-between bg-transparent p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]" : "hidden"}>
        {phase === "ar" && (
          <>
            <p
              role="status"
              className={cn(
                "max-w-md rounded-control px-4 py-2.5 text-center text-sm font-semibold text-white shadow-card",
                ready ? "bg-brand-600" : "bg-danger-600",
              )}
            >
              {ready ? "Поверхность подходит" : surface.status === "ok" ? "Удерживайте камеру неподвижно…" : statusText(surface)}
            </p>
            <Flyer draft={draft} tone={ready ? "ok" : "bad"} className="w-[58vw] max-w-[320px]" />
            <div className="flex w-full max-w-md flex-col gap-2">
              <Button size="lg" className="w-full" onClick={() => void place()} disabled={!ready}>
                Разместить
              </Button>
              <Button size="lg" variant="outline" className="w-full bg-white" onClick={() => void handleRef.current?.end()}>
                Выйти из камеры
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

type Tone = "ok" | "bad";

/** Виртуальная листовка: содержимое объявления в пропорциях A4, рамка — результат проверки поверхности. */
function Flyer({ draft, tone, className }: { draft: AdDraft; tone: Tone; className?: string }) {
  return (
    <article
      aria-label="Предпросмотр листовки"
      className={cn(
        "flex aspect-[210/297] flex-col overflow-hidden rounded-lg bg-white text-ink-900 shadow-lift outline outline-4 outline-offset-2 transition-[outline-color]",
        tone === "ok" ? "outline-brand-500" : "outline-danger-600",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 bg-brand-600 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide text-white">
        <span className="truncate">{draft.categoryName}</span>
        <span className="shrink-0 opacity-80">{AD_TYPE_LABEL[draft.type]}</span>
      </div>
      {draft.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- локальный object URL, оптимизация next/image не нужна
        <img src={draft.imageUrl} alt="" className="h-[40%] w-full shrink-0 object-cover" />
      )}
      <div className="flex min-h-0 flex-1 flex-col p-2.5">
        <h3 className="line-clamp-3 text-sm font-extrabold leading-tight sm:text-base">{draft.title}</h3>
        {draft.description && <p className="mt-1 line-clamp-6 min-h-0 overflow-hidden text-[11px] leading-snug text-ink-700">{draft.description}</p>}
        <p className="mt-auto pt-1.5 text-[10px] font-semibold text-brand-700">TezElon{draft.durationDays ? ` · ${draft.durationDays} дн.` : ""}</p>
      </div>
    </article>
  );
}
