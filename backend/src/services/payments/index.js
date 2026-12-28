import config from '../../config/env.js';

/**
 * Платёжные провайдеры пополнения кошелька.
 *
 * Интерфейс провайдера:
 *   id, title           — идентификатор и название
 *   isTest              — операции без настоящих денег
 *   available()         — можно ли сейчас создавать платежи
 *   createPayment(order) → { action: 'test_confirm' } | { action: 'redirect', url }
 *
 * Подключение настоящего провайдера (Payme, Click, Uzum): реализовать createPayment (ссылка на оплату)
 * и обработчик уведомлений провайдера (проверка подписи), который вызывает
 * wallet.service.completeTopUp / failTopUp. Зачисление уже идемпотентно и атомарно.
 * Сейчас настоящие провайдеры НЕ подключены: available() = false.
 */

const testProvider = {
  id: 'test',
  title: 'Тестовое пополнение',
  isTest: true,
  // Никогда не доступен в production (см. config.wallet.testTopUpEnabled)
  available: () => config.wallet.testTopUpEnabled && !config.isProduction,
  createPayment: async () => ({ action: 'test_confirm' }),
};

const notConnected = (id, title) => ({
  id,
  title,
  isTest: false,
  available: () => false,
  createPayment: async () => {
    throw new Error(`Payment provider "${id}" is not connected`);
  },
});

const PROVIDERS = [testProvider, notConnected('payme', 'Payme'), notConnected('click', 'Click'), notConnected('uzum', 'Uzum')];

export const getProvider = (id) => PROVIDERS.find((p) => p.id === id) ?? null;

/** Список для интерфейса: недоступные показываются как «скоро». */
export const listProviders = () =>
  PROVIDERS.filter((p) => !p.isTest || p.available()).map((p) => ({
    id: p.id,
    title: p.title,
    isTest: p.isTest,
    available: p.available(),
  }));
