"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert } from "@/components/ui/States";
import { useI18n } from "@/i18n";
import type { MessageKey } from "@/i18n/shared";

const MAX_SIDE = 1600; // уменьшаем снимок: лимит загрузки backend — 5 МБ

/**
 * Снимок поверхности ТОЛЬКО с живой камеры (getUserMedia). Выбора файла из галереи
 * нет намеренно: снимок — часть проверки присутствия на месте.
 * Камера и геолокация работают только в защищённом контексте (https или localhost).
 */
export function CameraCapture({ onCapture, busy }: { onCapture: (image: Blob) => void; busy: boolean }) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);

  const start = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("camera.noBrowser");
      return;
    }
    try {
      setStream(await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }));
    } catch {
      setError("camera.denied");
    }
  };

  const shoot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => blob && onCapture(blob), "image/jpeg", 0.85);
  };

  return (
    <div>
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-card bg-night">
        <video ref={videoRef} autoPlay playsInline muted className={stream ? "h-full w-full object-cover" : "hidden"} />
        {!stream && (
          <div className="p-6 text-center text-ink-300">
            <Icon name="camera" size={40} className="mx-auto" />
            <p className="mt-2 text-sm">{t("camera.aim")}</p>
          </div>
        )}
      </div>
      {error && (
        <div className="mt-3">
          <Alert>{t(error)}</Alert>
        </div>
      )}
      <div className="mt-3">
        {stream ? (
          <Button size="lg" className="w-full" onClick={shoot} disabled={busy}>
            <Icon name="camera" size={18} /> {busy ? t("gps.searching") : t("camera.shoot")}
          </Button>
        ) : (
          <Button size="lg" className="w-full" onClick={() => void start()}>
            <Icon name="camera" size={18} /> {t("camera.turnOn")}
          </Button>
        )}
      </div>
    </div>
  );
}
