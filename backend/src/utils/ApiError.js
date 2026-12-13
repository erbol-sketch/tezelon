/**
 * Операционная ошибка с HTTP-статусом. Сообщение безопасно показывать клиенту.
 */
export default class ApiError extends Error {
  constructor(statusCode, message, { code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }

  static badRequest(message = 'Bad request', opts) {
    return new ApiError(400, message, opts);
  }
  static unauthorized(message = 'Authentication required', opts) {
    return new ApiError(401, message, opts);
  }
  static forbidden(message = 'Access denied', opts) {
    return new ApiError(403, message, opts);
  }
  static notFound(message = 'Resource not found', opts) {
    return new ApiError(404, message, opts);
  }
  static conflict(message = 'Conflict', opts) {
    return new ApiError(409, message, opts);
  }
  static unprocessable(message = 'Unprocessable entity', opts) {
    return new ApiError(422, message, opts);
  }
  static serviceUnavailable(message = 'Service unavailable', opts) {
    return new ApiError(503, message, opts);
  }
}
