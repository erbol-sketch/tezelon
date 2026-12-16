import { API_URL } from "@/lib/config";
import type { ApiFailure, ApiSuccess } from "@/types/api";
import { tokenStore } from "./tokenStore";

/** Ошибка ответа backend с HTTP-статусом и машинным кодом. status 0 — сеть недоступна. */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly errors?: unknown;

  constructor(status: number, message: string, code?: string, errors?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

type Query = Record<string, string | number | undefined | null | false>;

export interface ApiRequest {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: Query;
  /** Объект → JSON; FormData отправляется как multipart */
  body?: unknown;
  /** Не прикладывать JWT (вход, регистрация) */
  anonymous?: boolean;
  signal?: AbortSignal;
  /** По умолчанию 30 с; загрузка снимка — дольше */
  timeoutMs?: number;
}

const buildUrl = (path: string, query?: Query) => {
  const params = Object.entries(query ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== false && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return `${API_URL}${path}${params.length ? `?${params.join("&")}` : ""}`;
};

/**
 * Отправка FormData с файлами. Глобальный fetch в Expo не принимает файл React Native { uri, name, type }
 * («Unsupported FormDataPart implementation»), а XMLHttpRequest читает его нативно.
 * Content-Type не задаём: boundary для multipart добавляет сама платформа.
 */
const sendForm = (url: string, method: string, headers: Record<string, string>, form: FormData, signal: AbortSignal) =>
  new Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>((resolve, reject) => {
    if (signal.aborted) return reject(new Error("aborted"));
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    xhr.onload = () => resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: async () => JSON.parse(xhr.responseText) });
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new Error("aborted"));
    xhr.onloadend = () => signal.removeEventListener("abort", onAbort);
    signal.addEventListener("abort", onAbort);
    xhr.open(method, url);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.send(form);
  });

/**
 * Единая точка запросов к существующему backend. Возвращает конверт { success, message, data, meta }.
 * 401 на запрос с токеном — токен истёк или отозван: токен удаляется, приложение переходит в «не вошёл».
 * Render (бесплатный план) может «просыпаться» до минуты — отсюда щедрый таймаут.
 */
export async function apiFetch<T>(path: string, { method = "GET", query, body, anonymous, signal, timeoutMs = 30_000 }: ApiRequest = {}): Promise<ApiSuccess<T>> {
  const token = anonymous ? null : tokenStore.get();
  const isForm = body instanceof FormData;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);

  const url = buildUrl(path, query);
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  let res: Pick<Response, "ok" | "status" | "json">;
  try {
    res = isForm
      ? await sendForm(url, method, headers, body, controller.signal)
      : await fetch(url, { method, signal: controller.signal, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    if (signal?.aborted) throw new ApiError(0, "Запрос отменён", "ABORTED");
    throw new ApiError(0, "Сервер недоступен. Проверьте интернет и попробуйте ещё раз.", "NETWORK");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }

  let parsed: (ApiSuccess<T> | ApiFailure) | null = null;
  try {
    parsed = await res.json();
  } catch {
    // пустой или не-JSON ответ
  }

  if (!res.ok || !parsed || parsed.success !== true) {
    if (res.status === 401 && token) await tokenStore.clear();
    const failure = parsed && parsed.success === false ? parsed : null;
    throw new ApiError(res.status, failure?.message ?? `Ошибка запроса (${res.status})`, failure?.code, failure?.errors);
  }
  return parsed;
}
