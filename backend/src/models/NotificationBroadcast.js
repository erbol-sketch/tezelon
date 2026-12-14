import mongoose from 'mongoose';
import { NOTIFICATION_MESSAGE_MAX, NOTIFICATION_TITLE_MAX } from './Notification.js';

export const BROADCAST_STATUSES = ['sending', 'completed', 'failed'];

/** Рассылка администратора всем пользователям: журнал и ключ идемпотентности. */
const broadcastSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: NOTIFICATION_TITLE_MAX },
    message: { type: String, required: true, trim: true, maxlength: NOTIFICATION_MESSAGE_MAX },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Ключ от клиента: повтор того же запроса (двойной клик, повтор после сбоя сети) не создаёт новую рассылку
    idempotencyKey: { type: String, required: true },
    status: { type: String, enum: BROADCAST_STATUSES, default: 'sending' },
    recipientsCount: { type: Number, default: 0, min: 0 },
    completedAt: { type: Date },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

broadcastSchema.index({ createdBy: 1, idempotencyKey: 1 }, { unique: true });
broadcastSchema.index({ createdAt: -1 });

const NotificationBroadcast = mongoose.model('NotificationBroadcast', broadcastSchema);
export default NotificationBroadcast;
