/**
 * Состояние незавершённой публикации в памяти вкладки: переход на страницу пополнения и «Назад»
 * возвращают пользователя на тот же шаг с теми же данными (переходы Next.js не перезагружают страницу).
 * После перезагрузки вкладки данные не восстанавливаются — сессию публикации нужно начать заново.
 * Привязано к пользователю: другой аккаунт в той же вкладке чужой черновик не увидит.
 */
import type { Advertisement, AdType, Location, PublicationSession } from "@/types/domain";
import type { MessageKey } from "@/i18n/shared";
import type { AdDraft } from "./PlacementStep";

export type PublishStep = "place" | "details" | "placement" | "done";
export type PublishPlace = { kind: "group"; title: MessageKey } | { kind: "surface"; location: Location };

/** Поля формы шага «Объявление», ещё не отправленные кнопкой «Далее». */
export interface DraftFields {
  type?: AdType;
  categoryId?: string;
  title?: string;
  description?: string;
  durationDays?: number;
}

export interface PublishMemory {
  userId: string;
  step: PublishStep;
  place: PublishPlace | null;
  session: PublicationSession | null;
  draft: AdDraft | null;
  created: Advertisement | null;
  fields?: DraftFields;
}

let memory: PublishMemory | null = null;

export const readPublishMemory = (userId: string | undefined) => (memory && userId && memory.userId === userId ? memory : null);

export const writePublishMemory = (next: Omit<PublishMemory, "fields"> | null) => {
  memory = next ? { ...next, fields: memory?.userId === next.userId ? memory.fields : undefined } : null;
};

export const rememberDraftFields = (userId: string, fields: DraftFields) => {
  if (memory?.userId === userId) memory = { ...memory, fields };
};
