import { matchedData, validationResult } from 'express-validator';
import ApiError from '../utils/ApiError.js';

/**
 * Запускает цепочки express-validator и возвращает 400 с подробностями.
 * Очищенные значения кладутся в req.validated.{body,query,params}.
 */
const validate = (chains) => async (req, res, next) => {
  try {
    for (const chain of chains) {
      await chain.run(req);
    }
    const result = validationResult(req);
    if (!result.isEmpty()) {
      const details = result.array().map((e) => ({ field: e.path, message: e.msg, location: e.location }));
      return next(ApiError.badRequest('Validation failed', { details }));
    }
    req.validated = {
      body: matchedData(req, { locations: ['body'] }),
      query: matchedData(req, { locations: ['query'] }),
      params: matchedData(req, { locations: ['params'] }),
    };
    next();
  } catch (err) {
    next(err);
  }
};

export default validate;
