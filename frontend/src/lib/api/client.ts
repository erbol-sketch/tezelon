import { tokenStore } from "@/lib/auth/tokenStore";
import { API_URL } from "@/lib/config";
import type { ApiFailure, ApiSuccess } from "@/types/api";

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

export interface ApiRequest extends Omit<RequestInit, "body"> {
  query?: Query;
  /** Объект → JSON; FormData отправляется как multipart */
  body?: unknown;
  /** Не прикладывать JWT, даже если пользователь вошёл (вход, регистрация) */
  anonymous?: boolean;
}

const buildUrl = (path: string, query?: Query) => {
  const url = new URL(`${API_URL}${path}`);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== false && v !== "") url.searchParams.set(k, String(v));
  }
  return url.toString();
};

/**
 * Единая точка запросов к backend. Возвращает конверт { success, message, data, meta }.
 * В браузере автоматически прикладывает JWT. Ответ 401 на запрос с токеном означает,
 * что токен истёк или отозван (logout на другом устройстве): токен удаляется,
 * интерфейс переходит в состояние «не вошёл».
 */
export async function apiFetch<T>(path: string, { query, body, anonymous, headers, ...init }: ApiRequest = {}): Promise<ApiSuccess<T>> {
  const token = anonymous ? null : tokenStore.get();
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;

  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), {
      ...init,
      headers: {
        Accept: "application/json",
        ...(body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Сервер недоступен. Проверьте подключение и попробуйте ещё раз.");
  }

  let parsed: ApiSuccess<T> | ApiFailure | null = null;
  try {
    parsed = await res.json();
  } catch {
    // пустой или не-JSON ответ
  }

  if (!res.ok || !parsed || parsed.success !== true) {
    if (res.status === 401 && token) tokenStore.clear();
    const failure = parsed && parsed.success === false ? parsed : null;
    throw new ApiError(res.status, failure?.message ?? `Request failed (${res.status})`, failure?.code, failure?.errors);
  }
  return parsed;
}
