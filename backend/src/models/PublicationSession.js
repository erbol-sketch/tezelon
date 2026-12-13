import mongoose from 'mongoose';
import { CAPTURE_METHODS } from './Advertisement.js';

export const SESSION_STATUSES = ['started', 'verified', 'consumed', 'failed', 'cancelled'];

const imageSchema = new mongoose.Schema(
  { url: { type: String, required: true }, publicId: { type: String, required: true } },
  { _id: false }
);

/**
 * Сессия публикации — короткоживущий процесс «я стою у поверхности и снимаю её».
 *
 * 1. Клиент открывает сессию для конкретной локации (POST /publications).
 * 2. Загружает снимок камеры с метаданными (POST /upload/image, purpose=capture):
 *    сервер проверяет расстояние, точность GPS, свежесть снимка.
 * 3. (опционально) загружает изображение объявления (purpose=content).
 * 4. Создаёт объявление (POST /advertisements) — сессия атомарно «потребляется».
 *
 * Изображение, не загруженное в рамках текущей сессии, опубликовать нельзя.
 *
 * Поле verification.attestation зарезервировано для будущей интеграции
 * с аттестацией устройства (Play Integrity / App Attest) и anti-spoofing.
 */
const publicationSessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Поверхность (старый сценарий). null — публикация в динамическую группу:
    // группа определяется при создании объявления по проверенной точке снимка.
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null },
    status: { type: String, enum: SESSION_STATUSES, default: 'started' },
    expiresAt: { type: Date, required: true },
    captureAttempts: { type: Number, default: 0 },
    // Автоматические отказы (hybrid): сессия не расходуется при REJECT,
    // но число повторов ограничено MAX_AUTO_REJECTIONS_PER_SESSION.
    autoRejectCount: { type: Number, default: 0 },
    captureImage: { type: imageSchema },
    contentImage: { type: imageSchema },
    captureMetadata: {
      capturedAt: Date,
      latitude: Number,
      longitude: Number,
      accuracy: Number,
      captureMethod: { type: String, enum: CAPTURE_METHODS },
    },
    verification: {
      passed: { type: Boolean, default: false },
      // client_reported — проверены только данные клиента (их можно подделать)
      level: { type: String, enum: ['none', 'client_reported', 'device_attested'], default: 'none' },
      distanceMeters: Number,
      captureAgeSeconds: Number,
      failureReasons: [String],
      verifiedAt: Date,
      attestation: {
        provider: { type: String, default: null },
        verified: { type: Boolean, default: false },
      },
    },
    advertisement: { type: mongoose.Schema.Types.ObjectId, ref: 'Advertisement' },
    consumedAt: Date,
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

publicationSessionSchema.index({ user: 1, status: 1 });
publicationSessionSchema.index({ status: 1, expiresAt: 1 });

const PublicationSession = mongoose.model('PublicationSession', publicationSessionSchema);
export default PublicationSession;
