/**
 * Снимок с живой камеры (getUserMedia) без выбора файла из галереи — часть проверки присутствия.
 * Шаг «Размещение» показывает поток камеры и снимает кадр из него же (frameToJpeg).
 */
const MAX_SIDE = 1600; // лимит загрузки backend — 5 МБ

export class CameraError extends Error {}

export const openRearCamera = async (): Promise<MediaStream> => {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new CameraError("Камера недоступна в этом браузере. Нужен https или localhost.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
  } catch (e) {
    if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError")) {
      throw new CameraError("Нет доступа к камере. Разрешите его в настройках браузера.");
    }
    throw new CameraError("Камера занята или недоступна.");
  }
};

export const frameToJpeg = (video: HTMLVideoElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    if (!video.videoWidth) return reject(new CameraError("Камера ещё не передаёт изображение."));
    const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new CameraError("Не удалось сохранить снимок."))), "image/jpeg", 0.85);
  });
