import Notification from '../models/Notification.js';
import NotificationBroadcast from '../models/NotificationBroadcast.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { buildPageMeta } from '../utils/pagination.js';

/** Размер пакета записи при рассылке: память и время одного запроса к MongoDB ограничены. */
export const BROADCAST_BATCH_SIZE = 1000;

const PUBLIC_FIELDS = 'title message readAt createdAt';

// ───────────── Уведомления текущего пользователя ─────────────
// Получатель всегда берётся из JWT (req.user), а не из запроса: чужие уведомления недоступны.

export const listNotifications = async (userId, pagination) => {
  const filter = { user: userId };
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit).select(PUBLIC_FIELDS).lean(),
    Notification.countDocuments(filter),
    countUnread(userId),
  ]);
  return { items, meta: { ...buildPageMeta(pagination, total), unreadCount } };
};

/**
 * Персональное уведомление одному пользователю (например, об операции кошелька).
 * Ошибка записи уведомления не должна ломать основную операцию — она логируется.
 */
export const notifyUser = async (userId, title, message) => {
  try {
    await Notification.create({ user: userId, title, message });
  } catch (err) {
    console.error('[notifications] failed to notify user:', err?.message);
  }
};

export const countUnread = (userId) => Notification.countDocuments({ user: userId, readAt: null });

/** Отметить прочитанным. Повторная отметка не меняет время прочтения; чужое уведомление — 404. */
export const markAsRead = async (userId, notificationId) => {
  const updated = await Notification.findOneAndUpdate(
    { _id: notificationId, user: userId, readAt: null },
    { $set: { readAt: new Date() } },
    { returnDocument: 'after', projection: PUBLIC_FIELDS }
  ).lean();
  if (updated) return updated;
  const existing = await Notification.findOne({ _id: notificationId, user: userId }).select(PUBLIC_FIELDS).lean();
  if (!existing) throw ApiError.notFound('Notification not found');
  return existing;
};

export const markAllAsRead = async (userId) => {
  const result = await Notification.updateMany({ user: userId, readAt: null }, { $set: { readAt: new Date() } });
  return { updated: result.modifiedCount };
};

// ───────────── Рассылка (администратор) ─────────────

/**
 * Доставка рассылки пакетами по BROADCAST_BATCH_SIZE: курсор по пользователям и upsert по
 * уникальному ключу { broadcast, user }. Повторный запуск (после сбоя или параллельный повтор)
 * догоняет недоставленных и не создаёт дублей. Получатели — незаблокированные пользователи,
 * зарегистрированные до создания рассылки (повтор не захватывает новых).
 */
const deliverBroadcast = async (broadcast) => {
  const { _id, title, message, createdAt } = broadcast;
  const cursor = User.find({ isBlocked: { $ne: true }, createdAt: { $lte: createdAt } })
    .select('_id')
    .sort({ _id: 1 })
    .lean()
    .cursor({ batchSize: BROADCAST_BATCH_SIZE });

  const writeBatch = (userIds) =>
    Notification.bulkWrite(
      userIds.map((user) => ({
        updateOne: {
          filter: { broadcast: _id, user },
          update: { $setOnInsert: { broadcast: _id, user, title, message, readAt: null, createdAt } },
          upsert: true,
        },
      })),
      { ordered: false, timestamps: false }
    );

  try {
    let batch = [];
    for await (const u of cursor) {
      batch.push(u._id);
      if (batch.length >= BROADCAST_BATCH_SIZE) {
        await writeBatch(batch);
        batch = [];
      }
    }
    if (batch.length) await writeBatch(batch);

    const recipientsCount = await Notification.countDocuments({ broadcast: _id });
    return await NotificationBroadcast.findByIdAndUpdate(
      _id,
      { $set: { status: 'completed', recipientsCount, completedAt: new Date() } },
      { returnDocument: 'after' }
    ).lean();
  } catch (err) {
    await NotificationBroadcast.updateOne({ _id, status: 'sending' }, { $set: { status: 'failed' } }).catch(() => undefined);
    throw err;
  }
};

/**
 * Рассылка всем пользователям. Тот же idempotencyKey того же администратора возвращает
 * уже созданную рассылку (duplicate: true) вместо новой; незавершённая — доставляется до конца.
 */
export const broadcastToAllUsers = async (admin, { title, message, idempotencyKey }) => {
  let broadcast;
  try {
    broadcast = (await NotificationBroadcast.create({ title, message, idempotencyKey, createdBy: admin._id })).toObject();
  } catch (err) {
    if (err?.code !== 11000) throw err;
    broadcast = await NotificationBroadcast.findOne({ createdBy: admin._id, idempotencyKey }).lean();
    if (!broadcast) throw err;
    if (broadcast.title !== title || broadcast.message !== message) {
      throw ApiError.conflict('This idempotencyKey was already used for a different notification', { code: 'IDEMPOTENCY_KEY_REUSED' });
    }
    if (broadcast.status === 'completed') return { broadcast, duplicate: true };
    if (broadcast.status === 'failed') {
      await NotificationBroadcast.updateOne({ _id: broadcast._id }, { $set: { status: 'sending' } });
    }
    return { broadcast: await deliverBroadcast(broadcast), duplicate: true };
  }
  return { broadcast: await deliverBroadcast(broadcast), duplicate: false };
};

export const listBroadcasts = async (pagination) => {
  const [items, total] = await Promise.all([
    NotificationBroadcast.find()
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .select('-idempotencyKey')
      .populate('createdBy', 'name username')
      .lean(),
    NotificationBroadcast.countDocuments(),
  ]);
  return { items, meta: buildPageMeta(pagination, total) };
};
