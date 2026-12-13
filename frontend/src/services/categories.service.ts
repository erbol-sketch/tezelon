import { apiFetch } from "@/lib/api/client";
import type { Category } from "@/types/domain";

/** GET /categories — список категорий (кэшируется на время жизни страницы). */
let cache: Promise<Category[]> | null = null;
export const getCategories = () => {
  cache ??= apiFetch<Category[]>("/categories").then((r) => r.data).catch((e) => {
    cache = null;
    throw e;
  });
  return cache;
};
