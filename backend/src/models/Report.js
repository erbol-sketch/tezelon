import mongoose from 'mongoose';

/**
 * Причины, которые пользователь может выбрать при отправке жалобы (порядок — как в форме):
 * оскорбления, неприемлемый контент, мошенничество, спам, ложная информация, другое.
 */
export const REPORT_SUBMIT_REASONS = ['offensive', 'inappropriate', 'fraud', 'spam', 'misleading', 'other'];
// Устаревшие причины остаются допустимыми в схеме, чтобы сохранённые ранее жалобы читались и обрабатывались
export const LEGACY_REPORT_REASONS = ['illegal', 'wrong_location'];
export const REPORT_REASONS = [...REPORT_SUBMIT_REASONS, ...LEGACY_REPORT_REASONS];

/**
 * pending — новая; reviewed — взята на рассмотрение; resolved — нарушение подтверждено;
 * rejected — жалоба отклонена. resolved и rejected — окончательные решения.
 */
export const REPORT_STATUSES = ['pending', 'reviewed', 'resolved', 'rejected'];
export const REPORT_FINAL_STATUSES = ['resolved', 'rejected'];

export const REPORT_DESCRIPTION_MAX = 1000;
export const REPORT_NOTE_MAX = 500;

const historyEntrySchema = new mongoose.Schema(
  {
    status: { type: String, enum: REPORT_STATUSES, required: true },
    // Кто изменил статус: автор жалобы при создании или администратор
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: REPORT_NOTE_MAX },
    advertisementRemoved: { type: Boolean },
  },
  { _id: false }
);

const reportSchema = new mongoose.Schema(
  {
    advertisement: { type: mongoose.Schema.Types.ObjectId, ref: 'Advertisement', required: true },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Автор объявления на момент жалобы
    advertisementOwner: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    description: { type: String, trim: true, maxlength: REPORT_DESCRIPTION_MAX },
    status: { type: String, enum: REPORT_STATUSES, default: 'pending' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    resolutionNote: { type: String, trim: true, maxlength: REPORT_NOTE_MAX },
    // Объявление снято с публикации решением по этой жалобе
    advertisementRemoved: { type: Boolean, default: false },
    history: { type: [historyEntrySchema], default: [] },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

// Один пользователь — одна жалоба на объявление (уникальный индекс защищает и от одновременных запросов)
reportSchema.index({ advertisement: 1, reportedBy: 1 }, { unique: true });
reportSchema.index({ status: 1, createdAt: -1 });
// Ограничение частоты: жалобы пользователя за последнее время
reportSchema.index({ reportedBy: 1, createdAt: -1 });

const Report = mongoose.model('Report', reportSchema);
export default Report;
