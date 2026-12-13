import { apiFetch } from "@/lib/api/client";
import type { HealthData } from "@/types/api";

export const getHealth = async (): Promise<HealthData> => (await apiFetch<HealthData>("/health", { cache: "no-store" })).data;
