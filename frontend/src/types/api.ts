/** Формат ответов backend TezElon (src/utils/ApiResponse.js, error.middleware.js). */

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  success: true;
  message: string;
  data: T;
  meta?: PageMeta;
}

export interface ApiFailure {
  success: false;
  message: string;
  /** Машинный код ошибки, например LOCATION_FULL, EDIT_CONFLICT */
  code?: string;
  /** Подробности: ошибки валидации, причины отказа */
  errors?: unknown;
}

export interface HealthData {
  uptime: number;
  database: "connected" | "disconnected";
}
