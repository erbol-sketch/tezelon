import { ApiError } from "@/api/client";

/** Причины отказа проверки присутствия (backend services/presence.service.js) → понятный текст. */
const PRESENCE_REASONS: Record<string, string> = {
  GPS_ACCURACY_TOO_LOW: "GPS недостаточно точный. Выйдите на открытое место и подождите несколько секунд.",
  TOO_FAR_FROM_LOCATION: "Вы слишком далеко от места размещения.",
  CAPTURE_TOO_OLD: "Снимок устарел. Сделайте новый.",
  CAPTURE_TIMESTAMP_IN_FUTURE: "Проверьте дату и время на телефоне (должны устанавливаться автоматически).",
  CAPTURE_BEFORE_SESSION_START: "Снимок сделан до начала публикации. Сделайте новый.",
  INVALID_CAPTURE_TIMESTAMP: "Не удалось определить время съёмки. Сделайте новый снимок.",
  CAPTURE_METHOD_NOT_ALLOWED: "Снимок должен быть сделан камерой приложения.",
};

const CODES: Record<string, string> = {
  GROUP_FULL: "В этой группе уже 20 объявлений. Отойдите на другое место.",
  LOCATION_FULL: "На этой поверхности уже нет свободных мест.",
  LOCATION_UNAVAILABLE: "Это место сейчас недоступно для публикации.",
  GROUP_BUSY: "Группа сейчас обновляется. Попробуйте ещё раз через несколько секунд.",
  CAPTURE_NOT_VERIFIED: "Снимок места ещё не проверен. Сделайте снимок заново.",
  SELF_MODERATION_FORBIDDEN: "Нельзя одобрить собственное объявление — это должен сделать другой администратор.",
  IDEMPOTENCY_KEY_REUSED: "Этот запрос уже использован для другого текста. Измените текст и попробуйте снова.",
  NETWORK: "Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.",
};

/** Понятное пользователю сообщение для ошибки API. Тексты backend — английские, поэтому переводим по статусу и коду. */
export function errorMessage(e: unknown, context: "login" | "register" | "admin" | "default" = "default"): string {
  if (!(e instanceof ApiError)) return "Что-то пошло не так. Попробуйте ещё раз.";
  if (e.code === "PRESENCE_VERIFICATION_FAILED") {
    const reasons = (e.errors as { reasons?: string[] } | undefined)?.reasons ?? [];
    const texts = reasons.map((r) => PRESENCE_REASONS[r]).filter(Boolean);
    return texts.length ? texts.join("\n") : "Проверка местоположения не пройдена.";
  }
  if (e.code && CODES[e.code]) return CODES[e.code];
  if (e.status === 422 && /not open|expired|consumed/i.test(e.message)) return "Время на публикацию истекло (15 минут). Закройте и начните заново.";
  if (e.status === 429 && /capture attempts/i.test(e.message)) return "Превышено число попыток съёмки. Закройте и начните публикацию заново.";
  if (e.status === 0) return e.message;
  if (context === "login" && e.status === 401) return "Неверный email или пароль.";
  if (context === "register" && e.status === 409) return "Этот email или имя пользователя уже заняты.";
  if (context === "admin" && e.status === 409) return "Данные уже изменились: возможно, это обработал другой администратор. Закройте окно и проверьте список.";
  if (context === "admin" && e.status === 403) return "Недостаточно прав для этого действия.";
  if (e.status === 400) return "Проверьте правильность заполнения полей.";
  if (e.status === 401) return "Сессия истекла. Войдите снова.";
  if (e.status === 403) return "Действие недоступно для вашего аккаунта.";
  if (e.status === 404) return "Не найдено.";
  if (e.status === 429) return "Слишком много попыток. Подождите немного и попробуйте снова.";
  if (e.status >= 500) return "Сервер временно недоступен. Попробуйте позже.";
  return "Не удалось выполнить действие.";
}
