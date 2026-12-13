/**
 * Защита от NoSQL-инъекций: удаляет из body/query/params ключи,
 * начинающиеся с "$" или содержащие ".", например {"email": {"$gt": ""}}.
 *
 * В Express 5 req.query — это геттер, поэтому сохраняем очищенную копию
 * как собственное свойство запроса.
 */
const isDangerousKey = (key) => key.startsWith('$') || key.includes('.');

const sanitizeValue = (value, depth = 0) => {
  if (depth > 20) return undefined;
  if (Array.isArray(value)) return value.map((v) => sanitizeValue(v, depth + 1));
  if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    const clean = {};
    for (const [key, v] of Object.entries(value)) {
      if (isDangerousKey(key) || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      clean[key] = sanitizeValue(v, depth + 1);
    }
    return clean;
  }
  return value;
};

const sanitizeRequest = (req, res, next) => {
  if (req.body && typeof req.body === 'object') req.body = sanitizeValue(req.body);
  if (req.params) req.params = sanitizeValue(req.params);
  const query = sanitizeValue({ ...req.query });
  Object.defineProperty(req, 'query', { value: query, writable: true, configurable: true, enumerable: true });
  next();
};

export default sanitizeRequest;
