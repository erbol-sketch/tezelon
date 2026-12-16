import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Advertisement } from "@/types/domain";

/**
 * Избранное хранится на устройстве — как на сайте (localStorage): синхронизации
 * избранного с аккаунтом в API нет. Сохраняем снимок карточки, чтобы список
 * открывался без сети; актуальные данные подгружаются на странице объявления.
 */
const KEY = "tezelon:favorites";

export type FavoriteAd = Pick<Advertisement, "_id" | "title" | "type" | "imageUrl" | "expiresAt" | "location" | "category">;

interface FavoritesState {
  items: FavoriteAd[];
  isFavorite: (id: string) => boolean;
  toggle: (ad: FavoriteAd) => void;
}

const Ctx = createContext<FavoritesState | null>(null);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<FavoriteAd[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) setItems(parsed.filter((x): x is FavoriteAd => typeof x?._id === "string"));
      })
      .catch(() => undefined);
  }, []);

  const toggle = useCallback((ad: FavoriteAd) => {
    setItems((prev) => {
      const next = prev.some((x) => x._id === ad._id)
        ? prev.filter((x) => x._id !== ad._id)
        : [{ _id: ad._id, title: ad.title, type: ad.type, imageUrl: ad.imageUrl, expiresAt: ad.expiresAt, location: ad.location, category: ad.category }, ...prev];
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ items, toggle, isFavorite: (id: string) => items.some((x) => x._id === id) }), [items, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFavorites() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useFavorites вне FavoritesProvider");
  return ctx;
}
