import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { WALLET_CURRENCY } from './Wallet.js';

/**
 * Заказ на пополнение кошелька. В отличие от журнала, у заказа есть жизненный цикл:
 *   pending → paid | failed | cancelled | expired
 * Деньги зачисляются только при переходе pending → paid (атомарно, вместе с записью в журнале),
 * поэтому повторное уведомление провайдера не зачислит сумму дважды.
 */
export const TOPUP_STATUSES = ['pending', 'paid', 'failed', 'cancelled', 'expired'];

export const newOrderCode = () =>
  `TOP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const topUpOrderSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, default: newOrderCode },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isSafeInteger, message: 'amount must be an integer amount of UZS' },
    },
    currency: { type: String, enum: [WALLET_CURRENCY], default: WALLET_CURRENCY },
    provider: { type: String, required: true, trim: true, maxlength: 40 },
    status: { type: String, enum: TOPUP_STATUSES, default: 'pending' },
    isTest: { type: Boolean, default: false },
    // Идентификатор платежа у провайдера (для будущих Payme / Click / Uzum)
    providerPaymentId: { type: String, trim: true, maxlength: 200 },
    failureReason: { type: String, trim: true, maxlength: 300 },
    transaction: { type: mongoose.Schema.Types.ObjectId, ref: 'WalletTransaction' },
    paidAt: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

topUpOrderSchema.index({ code: 1 }, { unique: true });
topUpOrderSchema.index({ user: 1, createdAt: -1 });
topUpOrderSchema.index({ status: 1, expiresAt: 1 });
topUpOrderSchema.index({ provider: 1, providerPaymentId: 1 }, { unique: true, partialFilterExpression: { providerPaymentId: { $type: 'string' } } });

const TopUpOrder = mongoose.model('TopUpOrder', topUpOrderSchema);
export default TopUpOrder;
