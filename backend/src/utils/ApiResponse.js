/**
 * Единый формат успешных ответов:
 * { success: true, message, data, meta? }
 */
export default class ApiResponse {
  constructor(statusCode, data = null, message = 'OK', meta) {
    this.statusCode = statusCode;
    this.success = statusCode < 400;
    this.message = message;
    this.data = data;
    if (meta) this.meta = meta;
  }

  send(res) {
    const body = { success: this.success, message: this.message, data: this.data };
    if (this.meta) body.meta = this.meta;
    return res.status(this.statusCode).json(body);
  }

  static ok(res, data, message = 'OK', meta) {
    return new ApiResponse(200, data, message, meta).send(res);
  }

  static created(res, data, message = 'Created') {
    return new ApiResponse(201, data, message).send(res);
  }
}
