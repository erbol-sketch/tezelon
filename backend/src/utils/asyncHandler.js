/**
 * Оборачивает async-обработчик и передаёт ошибки в централизованный обработчик.
 */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export default asyncHandler;
