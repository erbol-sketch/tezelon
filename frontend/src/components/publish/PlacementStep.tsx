"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert } from "@/components/ui/States";
import { InsufficientFundsNotice } from "@/components/wallet/WalletParts";
import { useI18n } from "@/i18n";
import { ApiError } from "@/lib/api/client";
import { errorMessage, isPublicationExpired, LocalizedError, type MessageKey, presenceReasons } from "@/i18n/shared";
import { insufficientFunds } from "@/i18n/shared/wallet";
import { CameraError, frameToJpeg, openRearCamera } from "@/lib/camera";
import { cn } from "@/lib/cn";
import { GROUP_MAX_GPS_ACCURACY_METERS } from "@/lib/config";
import { getPosition } from "@/lib/geolocation";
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

type Phase = "preview" | "placing";

/**
 * Шаг «Размещение»: живая камера и виртуальная листовка по центру экрана.
 * Поверхность не распознаётся и не проверяется — пользователь сам наводит камеру и подтверждает.
 * После подтверждения: кадр с этой же камеры → GPS → проверка присутствия на backend → создание объявления.
 * Место объявления на карте определяют проверенные координаты пользователя, а не направление камеры.
 */
export function PlacementStep({
  session,
  draft,
  onCreated,
  onBack,
  onRestart,
  onVerified,
}: {
  session: PublicationSession;
  draft: AdDraft;
  onCreated: (ad: Advertisement) => void;
  onBack: () => void;
  onRestart: () => void;
  /** Снимок принят: после пополнения баланса повторяется только отправка, без нового кадра */
  onVerified?: () => void;
}) {
  const { t } = useI18n();
  const [error, setError] = useState<unknown>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [verified, setVerified] = useState(session.status === "verified");
  const [phase, setPhase] = useState<Phase>("preview");

  // ── Камера: реальное изображение, листовка поверх по центру ──
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraError, setCameraError] = useState<MessageKey | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    const video = videoRef.current;
    openRearCamera().then(
      (s) => {
        if (!active) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video) {
          video.srcObject = s;
          // autoPlay срабатывает не во всех мобильных браузерах — запускаем явно (muted + playsInline разрешены без жеста)
          video.play().catch(() => {});
        }
        setCameraError(null);
      },
      (e: unknown) => active && setCameraError(e instanceof CameraError ? e.key : "camera.busy"),
    );
    return () => {
      active = false;
      stream?.getTracks().forEach((t) => t.stop());
      if (video) video.srcObject = null;
      setCameraReady(false);
    };
  }, [cameraAttempt]);

  // ── Размещение: снимок + GPS (проверка присутствия backend) → создание объявления ──
  const submit = async () => {
    setPhase("placing");
    setError(null);
    try {
      if (!verified) {
        const video = videoRef.current;
        if (!video) throw new CameraError("camera.busy");
        // Кадр — с той же живой камеры, которую видит пользователь
        const image = await frameToJpeg(video);
        // Время — момент кадра; координаты запрашиваются сразу после него (для группы именно эта точка определяет группу)
        const capturedAt = new Date().toISOString();
        const pos = await getPosition();
        setAccuracy(pos.coords.accuracy);
        const result = await uploadCapture(session._id, image, {
          capturedAt,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        if (result.sessionStatus !== "verified") throw new LocalizedError("camera.notVerified");
        setVerified(true);
        onVerified?.();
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
      setPhase("preview");
    }
  };

  const reasons = presenceReasons(error, t);
  const funds = insufficientFunds(error);
  const code = error instanceof ApiError ? error.code : undefined;
  const expired = isPublicationExpired(error);
  const canRestart = expired || code === "GROUP_FULL" || code === "LOCATION_UNAVAILABLE";
  const placing = phase === "placing";
  // Снимок уже принят — повторяем только отправку (например, GROUP_BUSY), без нового кадра
  const canPlace = !canRestart && !placing && (verified || cameraReady);

  return (
    <section className="rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-6">
      <h2 className="mb-1 text-lg font-extrabold">{t("publish.placeTitle")}</h2>
      <p className="mb-4 text-sm text-ink-500">
        {t("publish.placeText")}
      </p>

      {/* Живая камера с листовкой по центру */}
      <div className="relative grid aspect-[3/4] max-h-[70vh] w-full place-items-center overflow-hidden rounded-card bg-night sm:aspect-[4/3]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedData={() => setCameraReady(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
        {cameraError && <p className="absolute inset-x-4 top-4 rounded-control bg-night/80 p-3 text-center text-sm text-white">{t(cameraError)}</p>}
        {!cameraError && !cameraReady && <p className="absolute inset-x-4 top-4 text-center text-sm text-white/80">{t("camera.starting")}</p>}
        <Flyer draft={draft} className="relative w-[52%] max-w-[260px]" />
        {placing && (
          <span className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap">
            <Badge tone="dark">{t("publish.placing")}</Badge>
          </span>
        )}
      </div>
      {cameraError && !verified && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setCameraAttempt((n) => n + 1)}>
          {t("camera.turnOn")}
        </Button>
      )}

      <div className="mt-4 space-y-3">
        {funds && <InsufficientFundsNotice info={funds} from="/publish" />}
        {error != null && !funds && (
          <Alert>
            {errorMessage(error, t)}
            {reasons.length > 0 && <span className="mt-1 block">{reasons.join(" ")}</span>}
            {accuracy !== null && reasons.length > 0 && (
              <span className="mt-1 block">
                {t("publish.shotAccuracy", { now: Math.round(accuracy), max: GROUP_MAX_GPS_ACCURACY_METERS })}
              </span>
            )}
            {code === "GROUP_BUSY" && <span className="mt-1 block">{t("publish.pressSendAgain")}</span>}
            {canRestart && (
              <button type="button" onClick={onRestart} className="mt-1 block font-semibold underline">
                {t("publish.restart")}
              </button>
            )}
          </Alert>
        )}

        <Button size="lg" className="w-full" onClick={() => void submit()} disabled={!canPlace}>
          <Icon name="camera" size={18} />{" "}
          {placing ? t("publish.placing") : error != null && verified ? t("publish.sendAgain") : error != null ? t("common.retry") : t("nav.create")}
        </Button>
        <div className="flex flex-wrap justify-between gap-3 text-sm font-semibold">
          <button type="button" onClick={onBack} disabled={placing} className="text-brand-700 disabled:opacity-50">
            ← {t("publish.edit")}
          </button>
          <button type="button" onClick={onRestart} disabled={placing} className="text-ink-500 hover:text-ink-900 disabled:opacity-50">
            {t("publish.cancel")}
          </button>
        </div>
      </div>
    </section>
  );
}

/** Виртуальная листовка: содержимое объявления в пропорциях A4 (бумага — всегда светлая). */
function Flyer({ draft, className }: { draft: AdDraft; className?: string }) {
  const { t } = useI18n();
  return (
    <article
      aria-label={t("publish.flyerPreview")}
      className={cn(
        "theme-light flex aspect-[210/297] flex-col overflow-hidden rounded-lg bg-surface text-ink-900 shadow-lift ring-1 ring-black/10",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 bg-brand-600 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide text-white">
        <span className="truncate">{draft.categoryName}</span>
        <span className="shrink-0 opacity-80">{t(`adType.${draft.type}`)}</span>
      </div>
      {draft.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- локальный object URL, оптимизация next/image не нужна
        <img src={draft.imageUrl} alt="" className="h-[40%] w-full shrink-0 object-cover" />
      )}
      <div className="flex min-h-0 flex-1 flex-col p-2.5">
        <h3 className="line-clamp-3 text-sm font-extrabold leading-tight sm:text-base">{draft.title}</h3>
        {draft.description && <p className="mt-1 line-clamp-6 min-h-0 overflow-hidden text-[11px] leading-snug text-ink-700">{draft.description}</p>}
        <p className="mt-auto pt-1.5 text-[10px] font-semibold text-brand-700">TezElon{draft.durationDays ? ` · ${t("common.daysShort", { n: draft.durationDays })}` : ""}</p>
      </div>
    </article>
  );
}
