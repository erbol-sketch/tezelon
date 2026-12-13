import mongoose from 'mongoose';
import { supportsTransactions } from '../config/db.js';

/**
 * Выполняет fn внутри транзакции MongoDB, если сервер их поддерживает
 * (replica set). session.withTransaction автоматически повторяет транзакцию
 * при TransientTransactionError (например, WriteConflict при одновременной
 * публикации на одну и ту же поверхность).
 *
 * Если транзакции не поддерживаются (standalone mongod), fn вызывается
 * с session = null. Код сервисов в этом случае опирается на атомарные
 * условные обновления и выполняет компенсирующие действия при ошибке.
 */
export const runInTransaction = async (fn) => {
  if (!supportsTransactions()) {
    return fn(null);
  }
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(
      async () => {
        result = await fn(session);
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }
    );
    return result;
  } finally {
    await session.endSession();
  }
};
