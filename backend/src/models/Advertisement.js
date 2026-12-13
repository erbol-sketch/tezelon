import mongoose from 'mongoose';
import pointSchema from './pointSchema.js';

export const AD_TYPES = ['virtual_paper', 'graffiti', 'photo'];
export const AD_STATUSES = ['pending', 'active', 'rejected', 'deleted', 'expired'];
export const MODERATION_STATUSES = ['pending', 'approved', 'auto_approved', 'rejected', 'auto_rejected'];
export const AUTO_MODERATION_VERDICTS = ['SAFE', 'REVIEW', 'REJECT'];
export const CAPTURE_METHODS = ['in_app_camera'];

const imageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: false }
);

/**
 * Метаданные съёмки на месте. ВНИМАНИЕ: значения GPS и время присылает
 * мобильный клиент — они могут быть подделаны и сами по себе НЕ доказывают
 * физическое присутствие пользователя.
 */
const captureMetadataSchema = new mongoose.Schema(
  {
    capturedAt: { type: Date, required: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    accuracy: { type: Number, required: true },
    captureMethod: { type: String, enum: CAPTURE_METHODS, required: true },
    distanceMeters: { type: Number },
    verificationLevel: { type: String },
  },
  { _id: false }
);

const advertisementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000 },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
    type: { type: String, enum: AD_TYPES, required: true },
    // Изображение объявления (для type=photo — в т.ч. заранее подготовленное AI-изображение)
    imageUrl: { type: String },
    imagePublicId: { type: String },
    // Снимок поверхности, сделанный камерой приложения на месте (доказательство + будущий AR-якорь)
    captureImage: { type: imageSchema },
    status: { type: String, enum: AD_STATUSES, default: 'pending' },
    moderationStatus: { type: String, enum: MODERATION_STATUSES, default: 'pending' },
    moderation: {
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reviewedAt: { type: Date },
      reason: { type: String, maxlength: 500 },
    },
    // Копия координат поверхности — для гео-запросов по объявлениям
    coordinates: { type: pointSchema, required: true },
    captureMetadata: { type: captureMetadataSchema, required: true },
    publicationSession: { type: mongoose.Schema.Types.ObjectId, ref: 'PublicationSession' },
    durationDays: { type: Number, required: true, min: 1 },
    activatedAt: { type: Date },
    // Устанавливается при активации: activatedAt + durationDays
    expiresAt: { type: Date, default: null },
    reportsCount: { type: Number, default: 0, min: 0 },
    // Аудит автоматической модерации (режим hybrid). Публично не отдаётся.
    autoModeration: {
      type: new mongoose.Schema(
        {
          verdict: { type: String, enum: AUTO_MODERATION_VERDICTS, required: true },
          // Подробные причины и совпавшие термины видит только администратор:
          // автору возвращается общий код (не раскрываем правила модерации)
          reasons: { type: [String], default: [], select: false },
          matchedTerms: { type: [String], default: [], select: false },
          rulesVersion: { type: String, required: true },
          checkedAt: { type: Date, required: true },
          // Для автоматически отклонённых: сессия, из которой была попытка.
          // Не используем поле publicationSession: оно уникально и закреплено
          // за единственным принятым объявлением сессии.
          publicationSession: { type: mongoose.Schema.Types.ObjectId, ref: 'PublicationSession' },
        },
        { _id: false }
      ),
      default: undefined,
    },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

advertisementSchema.index({ coordinates: '2dsphere' });
advertisementSchema.index({ location: 1, status: 1, expiresAt: 1 });
advertisementSchema.index({ status: 1, expiresAt: 1 });
advertisementSchema.index({ user: 1, createdAt: -1 });
advertisementSchema.index({ category: 1, status: 1 });
advertisementSchema.index({ publicationSession: 1 }, { unique: true, sparse: true });
advertisementSchema.index({ title: 'text', description: 'text' });

const Advertisement = mongoose.model('Advertisement', advertisementSchema);
export default Advertisement;
