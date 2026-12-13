/**
 * Снимок с живой камеры (getUserMedia) без выбора файла из галереи — часть проверки присутствия.
 * Используется после AR-проверки: AR-сессия держит камеру, поэтому кадр снимается
 * уже после её завершения, пока пользователь смотрит на ту же поверхность.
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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Открывает камеру и снимает кадр. Камеру после AR-сессии система освобождает не мгновенно —
 * поэтому несколько попыток открыть её; короткая пауза перед кадром нужна автоэкспозиции.
 */
export async function grabCameraFrame(attempts = 4): Promise<Blob> {
  let stream: MediaStream | null = null;
  for (let i = 0; i < attempts && !stream; i++) {
    try {
      stream = await openRearCamera();
    } catch (e) {
      if (i === attempts - 1 || (e instanceof CameraError && /доступа/.test(e.message))) throw e;
      await wait(400);
    }
  }
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
    for (let i = 0; i < 40 && !video.videoWidth; i++) await wait(50);
    await wait(500);
    return await frameToJpeg(video);
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  }
}
