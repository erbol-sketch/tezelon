import cors from 'cors';
import ApiError from '../utils/ApiError.js';

/** Приводит origin к каноническому виду: нижний регистр, без завершающего "/". */
export const normalizeOrigin = (value) => String(value || '').trim().replace(/\/+$/, '').toLowerCase();

/**
 * Same-origin: браузер отправляет заголовок Origin и для запросов к тому же
 * адресу (POST/PATCH/PUT/DELETE), например из Swagger UI на /api-docs.
 * Сравниваем Origin с собственным адресом API (протокол + Host). Чужой сайт
 * не может подделать Origin в браузере, поэтому это безопасно и в production.
 */
export const isSameOrigin = (req, origin) => {
  const host = req.get('host');
  if (!host) return false;
  return normalizeOrigin(origin) === normalizeOrigin(`${req.protocol}://${host}`);
};

/**
 * CORS с белым списком origin из конфигурации (CLIENT_URL).
 * - запросы без Origin (curl, мобильное приложение, сервер-сервер) не являются
 *   кросс-доменными браузерными запросами и пропускаются;
 * - same-origin запросы (Swagger UI самого API) разрешены;
 * - неизвестные origin получают 403, wildcard "*" не используется никогда,
 *   так как включены credentials.
 */
export const createCorsMiddleware = ({ allowedOrigins = [] } = {}) => {
  const allowList = new Set(allowedOrigins.map(normalizeOrigin).filter(Boolean));

  return cors((req, callback) => {
    const origin = req.get('origin');
    const allowed = !origin || allowList.has(normalizeOrigin(origin)) || isSameOrigin(req, origin);

    if (!allowed) return callback(ApiError.forbidden('Origin not allowed by CORS'));

    return callback(null, {
      // true → cors отражает конкретный Origin запроса, а не "*"
      origin: Boolean(origin),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
      optionsSuccessStatus: 204,
    });
  });
};

export default createCorsMiddleware;
