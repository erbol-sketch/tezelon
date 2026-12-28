import mongoose from 'mongoose';

export const WALLET_CURRENCY = 'UZS';

/**
 * Кошелёк пользователя: текущий остаток в сумах (целое число).
 * Остаток меняется только сервисом кошелька, всегда вместе с записью в журнале WalletTransaction
 * (в одной транзакции MongoDB). Отрицательный остаток запрещён и схемой, и условием обновления.
 * Кошелёк создаётся при первом обращении (upsert) с нулевым остатком.
 */
const walletSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    balance: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: { validator: Number.isSafeInteger, message: 'balance must be an integer amount of UZS' },
    },
    currency: { type: String, enum: [WALLET_CURRENCY], default: WALLET_CURRENCY },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

walletSchema.index({ user: 1 }, { unique: true });

const Wallet = mongoose.model('Wallet', walletSchema);
export default Wallet;
