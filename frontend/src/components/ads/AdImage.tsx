"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Фотография объявления целиком (object-contain): размеры задаёт контейнер, пропорции снимка сохраняются.
 * Если файл не загрузился — показываем fallback (заглушку без изображения).
 */
export function AdImage({ src, alt, sizes, preload, className, fallback }: { src: string; alt: string; sizes: string; preload?: boolean; className?: string; fallback: ReactNode }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return fallback;

  return (
    <div className={cn("relative overflow-hidden bg-ink-100", className)}>
      <Image src={src} alt={alt} fill preload={preload} sizes={sizes} className="object-contain" onError={() => setFailedSrc(src)} />
    </div>
  );
}
