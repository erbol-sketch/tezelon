"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert } from "@/components/ui/States";

const MAX_SIDE = 1600; // уменьшаем снимок: лимит загрузки backend — 5 МБ

/**
 * Снимок поверхности ТОЛЬКО с живой камеры (getUserMedia). Выбора файла из галереи
 * нет намеренно: снимок — часть проверки присутствия на месте.
 * Камера и геолокация работают только в защищённом контексте (https или localhost).
 */
export function CameraCapture({ onCapture, busy }: { onCapture: (image: Blob) => void; busy: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);

  const start = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Камера недоступна в этом браузере. Нужен https или localhost.");
      return;
    }
    try {
      setStream(await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }));
    } catch {
      setError("Нет доступа к камере. Разрешите его в настройках браузера.");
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
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-card bg-ink-900">
        <video ref={videoRef} autoPlay playsInline muted className={stream ? "h-full w-full object-cover" : "hidden"} />
        {!stream && (
          <div className="p-6 text-center text-ink-300">
            <Icon name="camera" size={40} className="mx-auto" />
            <p className="mt-2 text-sm">Наведите камеру на поверхность, где будет висеть объявление</p>
          </div>
        )}
      </div>
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="mt-3">
        {stream ? (
          <Button size="lg" className="w-full" onClick={shoot} disabled={busy}>
            <Icon name="camera" size={18} /> {busy ? "Проверяем местоположение…" : "Сделать снимок"}
          </Button>
        ) : (
          <Button size="lg" className="w-full" onClick={() => void start()}>
            <Icon name="camera" size={18} /> Включить камеру
          </Button>
        )}
      </div>
    </div>
  );
}
