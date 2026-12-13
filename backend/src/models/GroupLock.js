import mongoose from 'mongoose';

/**
 * Блокировка-аренда для Dynamic Ad Groups (уникальность по _id).
 *  _id = 'group-create'      — создание групп (запрет двух групп ближе радиуса);
 *  _id = 'group:<locationId>' — подсчёт и занятие места в конкретной группе (лимит 20).
 * Документ существует, пока блокировка удерживается; зависшая аренда
 * (упавший процесс) снимается по истечении expiresAt.
 */
const groupLockSchema = new mongoose.Schema(
  {
    _id: { type: String },
    owner: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

const GroupLock = mongoose.model('GroupLock', groupLockSchema);
export default GroupLock;
