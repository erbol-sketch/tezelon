import mongoose from 'mongoose';

export const NOTIFICATION_TITLE_MAX = 100;
export const NOTIFICATION_MESSAGE_MAX = 1000;

/**
 * Уведомление внутри приложения: одна запись на получателя.
 * Текст хранится в каждой записи — список читается одним запросом по индексу { user, createdAt },
 * и в будущем можно отправлять персональные уведомления без рассылки.
 */
const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: NOTIFICATION_TITLE_MAX },
    message: { type: String, required: true, trim: true, maxlength: NOTIFICATION_MESSAGE_MAX },
    // Рассылка, из которой создано уведомление (если есть)
    broadcast: { type: mongoose.Schema.Types.ObjectId, ref: 'NotificationBroadcast' },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: { versionKey: false } }
);

notificationSchema.index({ user: 1, createdAt: -1, _id: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
// Одна рассылка — не больше одного уведомления на пользователя (повтор и догоняющая доставка не создают дублей)
notificationSchema.index({ broadcast: 1, user: 1 }, { unique: true, partialFilterExpression: { broadcast: { $exists: true } } });

const Notification = mongoose.model('Notification', notificationSchema);
export default Notification;
