import { MongoMemoryReplSet } from 'mongodb-memory-server';

/**
 * Тесты работают ТОЛЬКО с временной in-memory базой MongoDB (replica set,
 * чтобы были доступны транзакции). Рабочая база никогда не используется.
 */
let replSet;

export async function setup({ provide }) {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    // Первый запуск mongod на Windows (антивирус, холодный диск) может занимать > 10 с
    instanceOpts: [{ launchTimeout: 60000 }],
  });
  provide('mongoUri', replSet.getUri());
}

export async function teardown() {
  await replSet?.stop();
}
