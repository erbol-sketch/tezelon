import { ApiError } from "./client";

/**
 * Тексты ошибок — общие с приложением (i18n/shared: errorMessage, fieldErrors, presenceReasons).
 * Здесь — только передача ошибки из серверного компонента в клиентский: классы ошибок через границу не проходят.
 */
export const plainError = (err: unknown) => (err instanceof ApiError ? { status: err.status, code: err.code } : null);
