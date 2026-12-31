import * as SecureStore from "expo-secure-store";

/**
 * JWT хранится в защищённом хранилище ОС (Keychain на iOS, Keystore на Android).
 * В памяти держим копию, чтобы не читать хранилище на каждый запрос.
 * Токен никогда не пишется в логи.
 */
const KEY = "tezelon.token";
let memory: string | null = null;
const listeners = new Set<() => void>();

export const tokenStore = {
  async load() {
    try {
      memory = await SecureStore.getItemAsync(KEY);
    } catch {
      memory = null;
    }
    return memory;
  },
  get: () => memory,
  async set(token: string) {
    memory = token;
    await SecureStore.setItemAsync(KEY, token);
  },
  async clear() {
    const had = memory !== null;
    memory = null;
    try {
      await SecureStore.deleteItemAsync(KEY);
    } catch {
      // нечего удалять
    }
    if (had) listeners.forEach((l) => l());
  },
  /** Вызывается, когда токен сброшен извне (401 от backend). */
  onCleared(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
