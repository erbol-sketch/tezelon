import dotenv from 'dotenv';

// В тестах переменные окружения задаёт tests/setup.js, .env не читаем,
// чтобы случайно не подключиться к рабочей базе данных.
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ quiet: true });
}

const HARD_LOCATION_CAPACITY_LIMIT = 20;

const toInt = (name, fallback, { min = -Infinity, max = Infinity } = {}) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`Environment variable ${name} must be an integer, got "${raw}"`);
  }
  if (value < min || value > max) {
    throw new Error(`Environment variable ${name} must be between ${min} and ${max}, got ${value}`);
  }
  return value;
};

const toBool = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  if (['true', '1', 'yes'].includes(raw.toLowerCase())) return true;
  if (['false', '0', 'no'].includes(raw.toLowerCase())) return false;
  throw new Error(`Environment variable ${name} must be a boolean, got "${raw}"`);
};

const toList = (name) =>
  (process.env[name] || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const errors = [];
if (!process.env.MONGODB_URI) errors.push('MONGODB_URI is required');
if (!process.env.JWT_SECRET) {
  errors.push('JWT_SECRET is required');
} else if (isProduction && process.env.JWT_SECRET.length < 32) {
  errors.push('JWT_SECRET must be at least 32 characters in production');
}
if (isProduction && !process.env.CLIENT_URL) {
  errors.push('CLIENT_URL is required in production (allowed CORS origins)');
}
// Wildcard недопустим: CORS работает с credentials, разрешённые origin перечисляются явно
if ((process.env.CLIENT_URL || '').split(',').some((s) => s.trim() === '*')) {
  errors.push('CLIENT_URL must list explicit origins; "*" is not allowed (credentials are enabled)');
}
// Режим модерации: manual (по умолчанию) | hybrid | auto. Без MODERATION_MODE режим
// выводится из AD_REQUIRE_APPROVAL (обратная совместимость).
export const MODERATION_MODES = ['manual', 'hybrid', 'auto'];
if (process.env.MODERATION_MODE && !MODERATION_MODES.includes(process.env.MODERATION_MODE)) {
  errors.push(`MODERATION_MODE must be one of: ${MODERATION_MODES.join(', ')}`);
}
if (errors.length) {
  throw new Error(`Invalid environment configuration:\n - ${errors.join('\n - ')}`);
}

const config = {
  nodeEnv,
  isProduction,
  isTest: nodeEnv === 'test',
  port: toInt('PORT', 5000, { min: 1, max: 65535 }),
  mongodbUri: process.env.MONGODB_URI,
  // Необязательные DNS-серверы для SRV-запросов (mongodb+srv://), если системный DNS их не обслуживает
  dnsServers: (process.env.DNS_SERVERS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  // Список разрешённых origin для CORS (Next.js фронтенд), через запятую
  clientUrls: (process.env.CLIENT_URL || 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    folder: process.env.CLOUDINARY_FOLDER || 'virtual-ads',
  },

  // Ёмкость поверхности: бизнес-правило — не более 20 активных объявлений,
  // переменная окружения может только уменьшить лимит, но не превысить 20.
  maxLocationCapacity: toInt('MAX_LOCATION_CAPACITY', HARD_LOCATION_CAPACITY_LIMIT, {
    min: 1,
    max: HARD_LOCATION_CAPACITY_LIMIT,
  }),
  hardLocationCapacityLimit: HARD_LOCATION_CAPACITY_LIMIT,
  // Радиус, в котором нельзя создать вторую поверхность того же типа (0 — отключено)
  locationDuplicateRadiusMeters: toInt('LOCATION_DUPLICATE_RADIUS_METERS', 3, { min: 0, max: 100 }),

  upload: {
    maxSizeMb: toInt('MAX_UPLOAD_SIZE_MB', 5, { min: 1, max: 5 }),
  },

  // Dynamic Ad Groups: группы объявлений, которые создают пользователи при публикации
  groups: {
    // Радиус присоединения и минимальное расстояние между группами
    radiusMeters: toInt('GROUP_RADIUS_METERS', 10, { min: 1, max: 100 }),
    // Для групп нужна точность GPS не хуже радиуса: иначе проверка «в 10 м» бессмысленна
    maxGpsAccuracyMeters: toInt('GROUP_MAX_GPS_ACCURACY_METERS', 10, { min: 1, max: 100 }),
    // Аренда блокировки создания/заполнения группы и ожидание её освобождения
    lockLeaseMs: toInt('GROUP_LOCK_LEASE_MS', 10_000, { min: 1000, max: 60_000 }),
    // Публикации в одну группу идут по очереди (доли секунды каждая): ожидание должно покрывать всплеск из ~20+ запросов
    lockWaitMs: toInt('GROUP_LOCK_WAIT_MS', 20_000, { min: 100, max: 60_000 }),
  },
  presence: {
    maxDistanceMeters: toInt('MAX_LOCATION_DISTANCE_METERS', 50, { min: 1 }),
    maxGpsAccuracyMeters: toInt('MAX_GPS_ACCURACY_METERS', 30, { min: 1 }),
    maxCaptureAgeSeconds: toInt('MAX_CAPTURE_AGE_SECONDS', 300, { min: 10 }),
    maxClockSkewSeconds: toInt('MAX_CLOCK_SKEW_SECONDS', 30, { min: 0 }),
    sessionTtlMinutes: toInt('PUBLICATION_SESSION_TTL_MINUTES', 15, { min: 1, max: 120 }),
    maxCaptureAttempts: toInt('MAX_CAPTURE_ATTEMPTS', 5, { min: 1, max: 50 }),
  },

  advertisements: {
    defaultDurationDays: toInt('AD_DEFAULT_DURATION_DAYS', 14, { min: 1 }),
    maxDurationDays: toInt('AD_MAX_DURATION_DAYS', 30, { min: 1 }),
    // true — новые объявления попадают в очередь модерации (pending);
    // false — публикуются сразу (active), если есть свободная ёмкость.
    requireApproval: toBool('AD_REQUIRE_APPROVAL', true),
    // Явно заданный режим модерации; undefined — выводится из requireApproval
    moderationMode: process.env.MODERATION_MODE || undefined,
    mapPreviewLimit: toInt('MAP_PREVIEW_LIMIT', 5, { min: 1, max: 20 }),
  },

  // Правила автоматической модерации (используются только в режиме hybrid)
  moderation: {
    minReputation: toInt('AUTO_MODERATION_MIN_REPUTATION', 3, { min: 0 }),
    minAccountAgeDays: toInt('AUTO_MODERATION_MIN_ACCOUNT_AGE_DAYS', 7, { min: 0 }),
    rejectionLookbackDays: toInt('AUTO_MODERATION_REJECTION_LOOKBACK_DAYS', 30, { min: 1 }),
    // Одно совпадение со стоп-словом никогда не даёт REJECT: минимум 2 разных термина
    rejectMinDistinctTerms: toInt('AUTO_MODERATION_REJECT_MIN_TERMS', 2, { min: 2, max: 10 }),
    maxAutoRejectionsPerSession: toInt('MAX_AUTO_REJECTIONS_PER_SESSION', 3, { min: 1, max: 10 }),
    blocklist: toList('MODERATION_BLOCKLIST'),
    reviewlist: toList('MODERATION_REVIEWLIST'),
  },

  jobs: {
    enabled: toBool('JOBS_ENABLED', nodeEnv !== 'test'),
    expirationIntervalMs: toInt('EXPIRATION_JOB_INTERVAL_MS', 60_000, { min: 1000 }),
    sessionCleanupIntervalMs: toInt('SESSION_CLEANUP_INTERVAL_MS', 300_000, { min: 1000 }),
  },

  // Внутренний кошелёк (UZS). Цена размещения — бизнес-правило, в коде (services/wallet.service.js).
  wallet: {
    // Списание за размещение. По умолчанию включено в development/test, выключено в production —
    // после подключения настоящего платёжного провайдера (WALLET_CHARGE_ENABLED=true).
    chargeEnabled: toBool('WALLET_CHARGE_ENABLED', !isProduction),
    // Тестовое пополнение (без денег). В production недоступно никогда, независимо от переменной.
    testTopUpEnabled: !isProduction && toBool('WALLET_TEST_TOPUP_ENABLED', true),
  },

  rateLimit: {
    windowMs: toInt('RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000, { min: 1000 }),
    max: toInt('RATE_LIMIT_MAX', 300, { min: 1 }),
    authMax: toInt('AUTH_RATE_LIMIT_MAX', 20, { min: 1 }),
  },
};

if (config.advertisements.defaultDurationDays > config.advertisements.maxDurationDays) {
  throw new Error('AD_DEFAULT_DURATION_DAYS must not exceed AD_MAX_DURATION_DAYS');
}

export default config;
