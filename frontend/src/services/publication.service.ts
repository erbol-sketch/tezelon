import { apiFetch } from "@/lib/api/client";
import type { PublicationSession, UploadResult } from "@/types/domain";

/**
 * POST /publications. Без locationId — публикация в динамическую группу: группа определяется
 * backend по точке проверенного снимка. С locationId — прежний сценарий одобренной поверхности.
 */
export const startPublication = async (locationId?: string) =>
  (await apiFetch<PublicationSession>("/publications", { method: "POST", body: locationId ? { locationId } : {} })).data;

/** DELETE /publications/:id — отменить сессию (файлы удаляет backend). */
export const cancelPublication = async (id: string) => {
  await apiFetch<null>(`/publications/${id}`, { method: "DELETE" });
};

export interface CaptureMetadata {
  capturedAt: string;
  latitude: number;
  longitude: number;
  accuracy: number;
}

/**
 * POST /upload/image, purpose=capture — снимок поверхности камерой приложения + GPS.
 * Backend проверяет присутствие (расстояние, точность, время) ДО загрузки в Cloudinary.
 */
export const uploadCapture = async (sessionId: string, image: Blob, meta: CaptureMetadata) => {
  const form = new FormData();
  form.append("publicationSessionId", sessionId);
  form.append("purpose", "capture");
  form.append("capturedAt", meta.capturedAt);
  form.append("latitude", String(meta.latitude));
  form.append("longitude", String(meta.longitude));
  form.append("accuracy", String(meta.accuracy));
  form.append("captureMethod", "in_app_camera");
  form.append("image", image, "capture.jpg");
  return (await apiFetch<UploadResult>("/upload/image", { method: "POST", body: form })).data;
};

/** POST /upload/image, purpose=content — изображение объявления (для photo и graffiti). */
export const uploadContent = async (sessionId: string, image: File) => {
  const form = new FormData();
  form.append("publicationSessionId", sessionId);
  form.append("purpose", "content");
  form.append("image", image, image.name);
  return (await apiFetch<UploadResult>("/upload/image", { method: "POST", body: form })).data;
};
