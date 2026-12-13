import { ApiError } from "./client";

/** Человекочитаемые сообщения для кодов ошибок backend. */
const CODE_MESSAGES: Record<string, string> = {
  LOCATION_FULL: "На этой поверхности нет свободных мест.",
  LOCATION_UNAVAILABLE: "Поверхность сейчас недоступна для публикации.",
  CAPTURE_NOT_VERIFIED: "Сначала сделайте снимок поверхности на месте.",
  PRESENCE_VERIFICATION_FAILED: "Не удалось подтвердить, что вы находитесь на месте.",
  GROUP_FULL: "Все группы в радиусе 10 м заполнены (20 из 20). Новую группу ближе 10 м к существующей создать нельзя — попробуйте позже или в другом месте.",
  GROUP_BUSY: "Сейчас здесь публикуют несколько человек одновременно. Повторите через пару секунд.",
  SELF_MODERATION_FORBIDDEN: "Нельзя одобрить собственное объявление — это должен сделать другой администратор.",
  GROUP_PUBLICATION_REQUIRED: "Это группа объявлений: публикация в неё идёт по вашему местоположению, без выбора на карте.",
};

const REASON_MESSAGES: Record<string, string> = {
  TOO_FAR_FROM_LOCATION: "вы слишком далеко от поверхности",
  GPS_ACCURACY_TOO_LOW: "низкая точность GPS — выйдите на открытое место и подождите",
  CAPTURE_TOO_OLD: "снимок сделан слишком давно",
  CAPTURE_TIMESTAMP_IN_FUTURE: "время на устройстве отличается от реального",
  CAPTURE_BEFORE_SESSION_START: "снимок сделан до начала публикации",
  INVALID_CAPTURE_TIMESTAMP: "некорректное время снимка",
  CAPTURE_METHOD_NOT_ALLOWED: "снимок должен быть сделан камерой приложения",
};

const STATUS_MESSAGES: Record<number, string> = {
  401: "Нужно войти в аккаунт.",
  403: "Недостаточно прав для этого действия.",
  404: "Не найдено.",
  413: "Файл слишком большой.",
  429: "Слишком много запросов. Подождите немного.",
};

export const presenceReasons = (err: unknown): string[] => {
  if (!(err instanceof ApiError) || !err.errors || typeof err.errors !== "object") return [];
  const { reasons, maxGpsAccuracyMeters } = err.errors as { reasons?: unknown; maxGpsAccuracyMeters?: unknown };
  if (!Array.isArray(reasons)) return [];
  return reasons.map((r) =>
    r === "GPS_ACCURACY_TOO_LOW" && typeof maxGpsAccuracyMeters === "number"
      ? `низкая точность GPS — нужна не хуже ${maxGpsAccuracyMeters} м. Выйдите на открытое место, подождите несколько секунд и переснимите`
      : (REASON_MESSAGES[String(r)] ?? String(r)),
  );
};

/** Ошибки валидации: [{ field, message }] → «поле: сообщение». */
export const validationMessages = (err: unknown): string[] =>
  err instanceof ApiError && Array.isArray(err.errors)
    ? (err.errors as Array<{ field?: string; message?: string }>).map((e) => (e.field ? `${e.field}: ${e.message}` : String(e.message)))
    : [];

export const errorMessage = (err: unknown): string => {
  if (!(err instanceof ApiError)) return "Что-то пошло не так. Попробуйте ещё раз.";
  if (err.code && CODE_MESSAGES[err.code]) return CODE_MESSAGES[err.code];
  if (err.status === 0 || err.status >= 500) return err.status === 0 ? err.message : "Ошибка сервера. Попробуйте позже.";
  if (err.status === 401 && err.message === "Invalid email or password") return "Неверный email или пароль.";
  return err.message || STATUS_MESSAGES[err.status] || "Ошибка запроса.";
};
