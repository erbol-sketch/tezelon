import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { WALLET_CURRENCY } from './Wallet.js';

/**
 * Журнал денежных операций (ledger). НЕИЗМЕНЯЕМЫЙ: запись создаётся один раз в окончательном
 * состоянии и никогда не обновляется и не удаляется (см. хуки ниже). Ошибка исправляется новой
 * связанной операцией (refund / adjustment с relatedTransaction).
 *
 *  type        direction  что это
 *  topup       credit     пополнение (TopUpOrder)
 *  charge      debit      списание за размещение объявления
 *  refund      credit     возврат списания (relatedTransaction → charge)
 *  adjustment  credit/debit  корректировка администратором (createdBy, обязательная причина)
 *
 * status: completed — остаток изменён на amount; failed — операция не состоялась, остаток не менялся
 * (например, отклонённое пополнение или нехватка средств при размещении).
 */
export const TRANSACTION_TYPES = ['topup', 'charge', 'refund', 'adjustment'];
export const TRANSACTION_DIRECTIONS = ['credit', 'debit'];
export const TRANSACTION_STATUSES = ['completed', 'failed'];

/** Уникальный читаемый ID операции: TX-<время base36>-<8 hex> */
export const newTransactionCode = () =>
  `TX-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const transactionSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, default: newTransactionCode },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: TRANSACTION_TYPES, required: true },
    direction: { type: String, enum: TRANSACTION_DIRECTIONS, required: true },
    // Сумма всегда положительная, знак задаёт direction
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isSafeInteger, message: 'amount must be an integer amount of UZS' },
    },
    currency: { type: String, enum: [WALLET_CURRENCY], default: WALLET_CURRENCY },
    status: { type: String, enum: TRANSACTION_STATUSES, required: true },
    // Остаток после операции (для completed)
    balanceAfter: { type: Number, min: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 500 },
    advertisement: { type: mongoose.Schema.Types.ObjectId, ref: 'Advertisement' },
    publicationSession: { type: mongoose.Schema.Types.ObjectId, ref: 'PublicationSession' },
    topUpOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'TopUpOrder' },
    relatedTransaction: { type: mongoose.Schema.Types.ObjectId, ref: 'WalletTransaction' },
    // Администратор, выполнивший корректировку или возврат
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    provider: { type: String, trim: true, maxlength: 40 },
    // Тестовая операция (без денег, только development/test)
    isTest: { type: Boolean, default: false },
    // Защита от повторной обработки: одно событие — одна запись
    idempotencyKey: { type: String, required: true, maxlength: 200 },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

transactionSchema.index({ code: 1 }, { unique: true });
transactionSchema.index({ idempotencyKey: 1 }, { unique: true });
transactionSchema.index({ user: 1, createdAt: -1, _id: -1 });
transactionSchema.index({ user: 1, type: 1, status: 1, createdAt: -1 });
transactionSchema.index({ type: 1, status: 1, createdAt: -1 });
transactionSchema.index({ createdAt: -1, _id: -1 });
transactionSchema.index({ advertisement: 1 });
transactionSchema.index({ relatedTransaction: 1 });

// ───── Неизменяемость журнала ─────
const immutable = function () {
  throw new Error('WalletTransaction is an immutable ledger: records cannot be modified or deleted');
};
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  transactionSchema.pre(op, immutable);
}
transactionSchema.pre('save', function guardSave() {
  if (!this.isNew) immutable();
});

const WalletTransaction = mongoose.model('WalletTransaction', transactionSchema);
export default WalletTransaction;
