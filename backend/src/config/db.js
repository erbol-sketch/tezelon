import dns from 'node:dns';
import mongoose from 'mongoose';
import config from './env.js';

mongoose.set('strictQuery', true);

let transactionsSupported = false;

/**
 * Подключение к MongoDB. После подключения проверяем, поддерживает ли сервер
 * транзакции (replica set / sharded cluster, например MongoDB Atlas).
 */
export const connectDB = async (uri = config.mongodbUri) => {
  // Строка mongodb+srv:// требует DNS SRV-запроса. Если Node получает от ОС
  // нерабочий DNS (например 127.0.0.1 → querySrv ECONNREFUSED), можно задать
  // DNS_SERVERS=8.8.8.8,1.1.1.1 в .env.
  if (config.dnsServers.length) dns.setServers(config.dnsServers);
  await mongoose.connect(uri, { autoIndex: true });
  await detectTransactionSupport();
  await mongoose.connection.syncIndexes?.();
  return mongoose.connection;
};

export const detectTransactionSupport = async () => {
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    transactionsSupported = Boolean(hello.setName) || hello.msg === 'isdbgrid';
  } catch {
    transactionsSupported = false;
  }
  if (!transactionsSupported && !config.isTest) {
    console.warn(
      '[db] MongoDB does not support transactions (standalone server). ' +
        'Atomic conditional updates with compensation will be used instead. ' +
        'Use a replica set (e.g. MongoDB Atlas) in production.'
    );
  }
  return transactionsSupported;
};

export const supportsTransactions = () => transactionsSupported;

/** Только для тестов: позволяет проверить режим без транзакций (standalone mongod). */
export const overrideTransactionSupport = (value) => {
  if (!config.isTest) throw new Error('overrideTransactionSupport is available only in tests');
  transactionsSupported = value;
};

export const disconnectDB = async () => {
  await mongoose.disconnect();
};
