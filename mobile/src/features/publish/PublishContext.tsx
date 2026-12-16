import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { cancelPublication } from "@/api/services";
import type { Advertisement, AdType, PublicationSession } from "@/types/domain";

export interface AdDraft {
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  type: AdType;
  durationDays: number;
  /** Локальный файл изображения объявления (для фото и граффити), уже загружен в сессию */
  contentUri?: string;
}

interface PublishState {
  session: PublicationSession | null;
  setSession: (s: PublicationSession | null) => void;
  draft: AdDraft | null;
  setDraft: (d: AdDraft) => void;
  created: Advertisement | null;
  setCreated: (a: Advertisement) => void;
  /** Отменить открытую сессию на backend (файлы удаляет backend). */
  abandon: () => Promise<void>;
}

const Ctx = createContext<PublishState | null>(null);

/**
 * Состояние одного процесса публикации. Если пользователь закрывает процесс до создания
 * объявления, сессия PublicationSession отменяется (backend ограничивает 3 открытые сессии).
 */
export function PublishProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<PublicationSession | null>(null);
  const [draft, setDraft] = useState<AdDraft | null>(null);
  const [created, setCreatedState] = useState<Advertisement | null>(null);
  const openId = useRef<string | null>(null);

  const setSession = useCallback((s: PublicationSession | null) => {
    openId.current = s?._id ?? null;
    setSessionState(s);
  }, []);

  const setCreated = useCallback((a: Advertisement) => {
    openId.current = null; // сессия использована
    setCreatedState(a);
  }, []);

  const abandon = useCallback(async () => {
    const id = openId.current;
    openId.current = null;
    if (id) await cancelPublication(id).catch(() => undefined);
  }, []);

  // Выход из процесса (закрытие модального экрана) — отменяем незавершённую сессию
  useEffect(() => () => void abandon(), [abandon]);

  const value = useMemo(() => ({ session, setSession, draft, setDraft, created, setCreated, abandon }), [session, setSession, draft, created, setCreated, abandon]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePublish() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePublish вне PublishProvider");
  return ctx;
}
