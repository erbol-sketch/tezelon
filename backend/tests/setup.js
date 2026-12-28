import { afterAll, beforeAll, beforeEach, inject, vi } from 'vitest';

// Переменные окружения задаются до загрузки приложения (импорт — динамический)
const baseUri = inject('mongoUri');
const url = new URL(baseUri);
url.pathname = '/virtual_ads_test';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = url.toString();
process.env.JWT_SECRET = 'test-secret-for-automated-tests-only-0123456789';
process.env.JWT_EXPIRES_IN = '1h';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.MAX_LOCATION_DISTANCE_METERS = '50';
process.env.MAX_GPS_ACCURACY_METERS = '30';
process.env.AD_REQUIRE_APPROVAL = 'true';
process.env.JOBS_ENABLED = 'false';
// Списание за размещение выключено для старых сценариев публикации; тесты кошелька включают его сами
process.env.WALLET_CHARGE_ENABLED = 'false';

// Cloudinary — внешний сервис; в тестах подменяем его, чтобы не загружать файлы
vi.mock('../src/config/cloudinary.js', () => {
  let counter = 0;
  return {
    isCloudinaryConfigured: vi.fn(() => true),
    uploadBufferToCloudinary: vi.fn(async () => {
      counter += 1;
      return {
        url: `https://res.cloudinary.com/test/image/upload/virtual-ads/test-${counter}.png`,
        publicId: `virtual-ads/test-${counter}`,
      };
    }),
    destroyFromCloudinary: vi.fn(async () => true),
  };
});

let mongoose;

beforeAll(async () => {
  const db = await import('../src/config/db.js');
  mongoose = (await import('mongoose')).default;
  if (mongoose.connection.readyState !== 1) {
    await db.connectDB(process.env.MONGODB_URI);
  }
  // Создаём индексы (2dsphere, unique) до запуска тестов
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});

beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  const { ensureDefaultCategories } = await import('../src/services/category.service.js');
  await ensureDefaultCategories();
});

afterAll(async () => {
  await mongoose?.disconnect();
});
