import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import config from '../config/env.js';
import * as wallet from '../controllers/wallet.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import validate from '../middleware/validate.middleware.js';
import { mongoIdParam } from '../validators/common.validator.js';
import { createTopUpValidator, listTransactionsValidator, testConfirmValidator, transactionRefParam } from '../validators/wallet.validator.js';

const router = Router();

// Создание заказов пополнения ограничено отдельно (защита от злоупотреблений)
const topUpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => config.isTest,
  message: { success: false, message: 'Too many top-up attempts, please try again later' },
});

// Только свой кошелёк: пользователь — из JWT
router.use(protect);

router.get('/', wallet.summary);
router.get('/transactions', validate(listTransactionsValidator), wallet.transactions);
router.get('/transactions/:id', validate(transactionRefParam), wallet.transaction);
router.get('/providers', wallet.providers);
router.post('/topups', topUpLimiter, validate(createTopUpValidator), wallet.createTopUp);
router.get('/topups/:id', validate([mongoIdParam('id')]), wallet.getTopUp);
// Тестовое подтверждение: сервис отказывает в production (TEST_TOPUP_DISABLED)
router.post('/topups/:id/test-confirm', topUpLimiter, validate(testConfirmValidator), wallet.confirmTestTopUp);

export default router;
