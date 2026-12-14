"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { StatusBadge } from "@/components/ads/StatusBadge";
import { AuthForm } from "@/components/auth/AuthForm";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuth } from "@/hooks/useAuth";
import { errorMessage, validationMessages } from "@/lib/api/errors";
import { categoryLabel } from "@/lib/categoryStyle";
import { cn } from "@/lib/cn";
import { GROUP_MAX_GPS_ACCURACY_METERS, GROUP_RADIUS_METERS } from "@/lib/config";
import { AD_TYPE_LABEL, SURFACE_TYPE_LABEL, formatDistance } from "@/lib/format";
import { GeoError, getPosition } from "@/lib/geolocation";
import { getCategories } from "@/services/categories.service";
import { getLocation, listNearbyGroups } from "@/services/locations.service";
import { cancelPublication, startPublication, uploadContent } from "@/services/publication.service";
import type { AdType, Advertisement, Location, PublicationSession } from "@/types/domain";
import { PlacementStep, type AdDraft } from "./PlacementStep";

type Step = "place" | "details" | "placement" | "done";
const STEPS: Array<{ id: Step; label: string }> = [
  { id: "place", label: "Место" },
  { id: "details", label: "Объявление" },
  { id: "placement", label: "Размещение" },
  { id: "done", label: "Модерация" },
];
const TYPES = Object.keys(AD_TYPE_LABEL) as AdType[];
const NEEDS_IMAGE: AdType[] = ["photo", "graffiti"];
const MAX_UPLOAD = 5 * 1024 * 1024;
const FIELD = "h-11 w-full rounded-control border border-ink-200 bg-surface px-3 text-sm focus:border-brand-500 focus:outline-none";

/** Куда публикуем: группа (по местоположению, без locationId) или одобренная поверхность (старый сценарий). */
type Place = { kind: "group"; title: string } | { kind: "surface"; location: Location };

const occupied = (g: Location) => g.occupiedSlots ?? g.activeAdvertisementsCount ?? 0;
const isFull = (g: Location) => occupied(g) >= g.maxAdvertisements;

/**
 * Публикация через backend flow:
 * 1. Место: POST /publications (без locationId — группа).
 * 2. Объявление: данные формы + [POST /upload/image (content)].
 * 3. Размещение: камера с листовкой по центру (без проверки поверхности) → POST /upload/image (capture + GPS) → POST /advertisements.
 * 4. Модерация: статус созданного объявления (manual: pending).
 * Группу (присоединение или создание) выбирает backend по точке проверенного снимка.
 */
export function PublishFlow({ initialSurfaceId }: { initialSurfaceId?: string }) {
  const { status } = useAuth();
  const [step, setStep] = useState<Step>("place");
  const [place, setPlace] = useState<Place | null>(null);
  const [session, setSession] = useState<PublicationSession | null>(null);
  const [draft, setDraft] = useState<AdDraft | null>(null);
  const [created, setCreated] = useState<Advertisement | null>(null);

  if (status === "loading") return <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />;
  if (status === "anonymous") {
    return (
      <div className="mx-auto max-w-md rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-8">
        <h2 className="mb-1 text-lg font-extrabold">Войдите, чтобы разместить объявление</h2>
        <p className="mb-5 text-sm text-ink-500">Публиковать могут только зарегистрированные пользователи.</p>
        <AuthForm />
      </div>
    );
  }

  const restart = () => {
    setStep("place");
    setPlace(null);
    setSession(null);
    setDraft(null);
    setCreated(null);
  };
  const cancelAndRestart = async () => {
    if (session) await cancelPublication(session._id).catch(() => undefined);
    restart();
  };

  return (
    <div className="space-y-5">
      <ol className="grid grid-cols-4 gap-2" aria-label="Шаги публикации">
        {STEPS.map((s, i) => {
          const current = STEPS.findIndex((x) => x.id === step);
          return (
            <li key={s.id} aria-current={i === current ? "step" : undefined} className="text-center">
              <div className={cn("h-1.5 rounded-full", i <= current ? "bg-brand-600" : "bg-ink-200")} />
              <span className={cn("mt-1.5 block text-[11px] font-semibold sm:text-xs", i === current ? "text-brand-700" : "text-ink-500")}>{s.label}</span>
            </li>
          );
        })}
      </ol>

      {step === "place" && (
        <PlaceStep
          initialSurfaceId={initialSurfaceId}
          onStarted={(p, s) => {
            setPlace(p);
            setSession(s);
            setStep("details");
          }}
        />
      )}
      {step === "details" && session && place && (
        <DetailsStep
          place={place}
          session={session}
          initial={draft}
          onNext={(d) => {
            setDraft(d);
            setStep("placement");
          }}
          onRestart={() => void cancelAndRestart()}
        />
      )}
      {step === "placement" && session && draft && (
        <PlacementStep
          session={session}
          draft={draft}
          onCreated={(ad) => {
            setCreated(ad);
            setStep("done");
          }}
          onBack={() => setStep("details")}
          onRestart={() => void cancelAndRestart()}
        />
      )}
      {step === "done" && created && <DoneStep ad={created} onAgain={restart} />}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-6">
      <h2 className="mb-4 text-lg font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

// ───────────── Шаг 1: место — группы рядом (или поверхность из ссылки) ─────────────
type Located = { state: "locating" } | { state: "ready"; pos: GeolocationPosition } | { state: "error"; error: unknown };

function PlaceStep({ initialSurfaceId, onStarted }: { initialSurfaceId?: string; onStarted: (place: Place, s: PublicationSession) => void }) {
  // Местоположение запрашивается сразу при открытии; «Обновить» повторяет запрос
  const [attempt, setAttempt] = useState(0);
  const [located, setLocated] = useState<Located>({ state: "locating" });
  useEffect(() => {
    let active = true;
    getPosition().then(
      (pos) => active && setLocated({ state: "ready", pos }),
      (error: unknown) => active && setLocated({ state: "error", error }),
    );
    return () => {
      active = false;
    };
  }, [attempt]);
  const relocate = () => {
    setLocated({ state: "locating" });
    setAttempt((n) => n + 1);
  };

  const pos = located.state === "ready" ? located.pos.coords : null;
  const groups = useApiQuery(pos ? `groups:${attempt}:${pos.latitude}:${pos.longitude}` : null, () =>
    listNearbyGroups(pos!.latitude, pos!.longitude, GROUP_RADIUS_METERS),
  );
  // Ссылка с карты (?surface=): одобренная поверхность — прежний сценарий; группа — обычная публикация по месту
  const preset = useApiQuery(initialSurfaceId ? `loc:${initialSurfaceId}` : null, () => getLocation(initialSurfaceId!));
  const presetSurface = preset.data && preset.data.kind !== "group" ? preset.data : null;

  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const start = async (key: string, place: Place, locationId?: string) => {
    setStarting(key);
    setError(null);
    try {
      onStarted(place, await startPublication(locationId));
    } catch (e) {
      setError(e);
      setStarting(null);
    }
  };

  const list = groups.data ?? [];
  const available = list.filter((g) => !isFull(g));
  const lowAccuracy = pos ? pos.accuracy > GROUP_MAX_GPS_ACCURACY_METERS : false;

  return (
    <>
      {presetSurface && (
        <Card title="Поверхность с карты">
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{presetSurface.name}</span>
              <span className="block truncate text-xs text-ink-500">
                {SURFACE_TYPE_LABEL[presetSurface.surfaceType]} · {presetSurface.address ?? "—"} · свободно {Math.max(0, presetSurface.availableSlots ?? 0)}
              </span>
            </span>
            <Button size="sm" onClick={() => void start("surface", { kind: "surface", location: presetSurface }, presetSurface._id)} disabled={starting !== null || (presetSurface.availableSlots ?? 0) <= 0}>
              {starting === "surface" ? "Открываем…" : "Выбрать"}
            </Button>
          </div>
        </Card>
      )}

      <Card title="Группа объявлений рядом с вами">
        <p className="mb-4 text-sm text-ink-500">
          Объявления в одном месте собираются в группу — до 20 объявлений в радиусе {GROUP_RADIUS_METERS} м. Публиковать можно только находясь на месте.
        </p>
        {preset.data?.kind === "group" && <div className="mb-4"><Alert tone="info">Публикация в группу идёт по вашему текущему местоположению.</Alert></div>}

        {/* Местоположение */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-control bg-ink-50 px-3 py-2.5 text-sm">
          <span className="flex items-center gap-2">
            <Icon name="crosshair" size={18} className="text-brand-700" />
            {located.state === "locating" && "Определяем местоположение…"}
            {located.state === "ready" && <>Местоположение определено, точность ±{Math.round(located.pos.coords.accuracy)} м</>}
            {located.state === "error" && "Местоположение не определено"}
          </span>
          <Button variant="outline" size="sm" onClick={relocate} disabled={located.state === "locating"}>
            Обновить
          </Button>
        </div>
        {located.state === "error" && <Alert>{located.error instanceof GeoError ? located.error.message : errorMessage(located.error)}</Alert>}
        {lowAccuracy && (
          <div className="mb-4">
            <Alert tone="info">
              Точность сейчас ±{Math.round(pos!.accuracy)} м, а для группы нужна не хуже {GROUP_MAX_GPS_ACCURACY_METERS} м. Выйдите на открытое место, подождите и нажмите «Обновить» — иначе снимок не примут.
            </Alert>
          </div>
        )}

        {/* Группы в радиусе */}
        {groups.loading && <div className="h-20 animate-pulse rounded-control bg-ink-100" aria-busy="true" />}
        {groups.error != null && <ErrorState error={groups.error} onRetry={groups.reload} className="py-6" />}
        {groups.data && (
          <>
            {list.length > 0 && (
              <ul className="mb-4 space-y-2">
                {list.map((g) => {
                  const used = occupied(g);
                  const full = isFull(g);
                  return (
                    <li key={g._id} className={cn("rounded-control border p-3", full ? "border-ink-200 bg-ink-50" : "border-brand-200")}>
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block truncate font-bold">{g.name}</span>
                          <span className="text-xs text-ink-500">{g.distanceMeters !== undefined ? `${formatDistance(g.distanceMeters)} от вас` : "рядом"}</span>
                        </span>
                        {full ? <Badge>Заполнена</Badge> : <Badge tone="success">Есть места</Badge>}
                      </div>
                      <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-ink-700">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-100">
                          <div className={cn("h-full rounded-full", full ? "bg-ink-400" : "bg-brand-600")} style={{ width: `${Math.min(100, (used / Math.max(1, g.maxAdvertisements)) * 100)}%` }} />
                        </div>
                        {used}/{g.maxAdvertisements}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {available.length > 0 ? (
              <>
                <Button size="lg" className="w-full" onClick={() => void start("group", { kind: "group", title: "Группа объявлений" })} disabled={starting !== null}>
                  <Icon name="plus" size={18} /> {starting === "group" ? "Открываем…" : "Присоединиться к группе"}
                </Button>
                <p className="mt-2 text-xs text-ink-500">Группа определяется по точке снимка: объявление попадёт в ближайшую группу со свободным местом.</p>
              </>
            ) : list.length > 0 ? (
              <Alert>Все группы рядом заполнены (20 из 20). Новую группу ближе {GROUP_RADIUS_METERS} м к существующей создать нельзя — попробуйте позже или в другом месте.</Alert>
            ) : (
              <>
                <p className="mb-3 text-sm text-ink-700">В радиусе {GROUP_RADIUS_METERS} м групп нет — вы можете создать новую здесь.</p>
                <Button size="lg" className="w-full" onClick={() => void start("group", { kind: "group", title: "Новая группа объявлений" })} disabled={starting !== null}>
                  <Icon name="plus" size={18} /> {starting === "group" ? "Открываем…" : "Создать новую группу здесь"}
                </Button>
              </>
            )}
          </>
        )}
        {error != null && <div className="mt-4"><Alert>{errorMessage(error)}</Alert></div>}
        <p className="mt-4 text-xs text-ink-500">
          Нет нужного места? <Link href="/map" className="font-semibold text-brand-700">Посмотрите карту</Link>
        </p>
      </Card>
    </>
  );
}

// ───────────── Шаг 2: содержимое объявления ─────────────
function DetailsStep({
  place,
  session,
  initial,
  onNext,
  onRestart,
}: {
  place: Place;
  session: PublicationSession;
  initial: AdDraft | null;
  onNext: (draft: AdDraft) => void;
  onRestart: () => void;
}) {
  const categories = useApiQuery("categories", getCategories);
  const [type, setType] = useState<AdType>(initial?.type ?? "virtual_paper");
  // Изображение уже загружено в сессию (при возврате с шага «Размещение» не загружаем повторно)
  const uploaded = useRef<{ url?: string }>(initial?.imageUrl ? { url: initial.imageUrl } : {});
  const [contentUploaded, setContentUploaded] = useState(Boolean(initial?.imageUrl));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const file = f.get("image");
    setPending(true);
    setError(null);
    try {
      if (NEEDS_IMAGE.includes(type) && !contentUploaded) {
        if (!(file instanceof File) || file.size === 0) throw new Error("Добавьте изображение объявления.");
        if (file.size > MAX_UPLOAD) throw new Error("Изображение больше 5 МБ.");
        await uploadContent(session._id, file);
        uploaded.current = { url: URL.createObjectURL(file) };
        setContentUploaded(true);
      }
      const categoryId = String(f.get("categoryId"));
      const category = categories.data?.find((c) => c._id === categoryId);
      onNext({
        type,
        categoryId,
        categoryName: category ? categoryLabel(category) : "",
        title: String(f.get("title")).trim(),
        description: String(f.get("description") ?? "").trim() || undefined,
        durationDays: Number(f.get("durationDays")) || undefined,
        imageUrl: NEEDS_IMAGE.includes(type) ? uploaded.current.url : undefined,
      });
    } catch (err) {
      setError(err);
      setPending(false);
    }
  };

  const details = validationMessages(error);
  const expired = error instanceof Error && /expired|no longer valid/i.test(error.message);

  return (
    <Card title="Заполните объявление">
      <Alert tone="info">
        {place.kind === "group" ? place.title : place.location.name}. Сессия действует до{" "}
        {new Date(session.expiresAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })} — после заполнения разместите листовку камерой.
      </Alert>
      <form onSubmit={onSubmit} className="mt-4 space-y-4">
        <fieldset>
          <legend className="text-sm font-semibold">Формат</legend>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {TYPES.map((t) => (
              <label key={t} className={cn("cursor-pointer rounded-control border px-3 py-2 text-center text-sm font-semibold", type === t ? "border-brand-600 bg-brand-50 text-brand-700" : "border-ink-200")}>
                <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
                {AD_TYPE_LABEL[t]}
              </label>
            ))}
          </div>
        </fieldset>
        {NEEDS_IMAGE.includes(type) && !contentUploaded && (
          <label className="block text-sm font-semibold">
            Изображение объявления
            <input name="image" type="file" accept="image/jpeg,image/png,image/webp" required className="mt-1 block w-full text-sm file:mr-3 file:rounded-control file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700" />
            <span className="mt-1 block text-xs font-medium text-ink-500">JPEG, PNG или WebP до 5 МБ — готовый макет или фото</span>
          </label>
        )}
        {NEEDS_IMAGE.includes(type) && contentUploaded && <p className="text-sm text-ink-500">Изображение объявления загружено.</p>}
        <label className="block text-sm font-semibold">
          Категория
          {/* key: после загрузки категорий defaultValue применяется заново (возврат с шага «Размещение») */}
          <select key={categories.data ? "ready" : "loading"} name="categoryId" required className={cn(FIELD, "mt-1")} disabled={!categories.data} defaultValue={initial?.categoryId ?? ""}>
            <option value="" disabled>{categories.loading ? "Загрузка…" : "Выберите категорию"}</option>
            {categories.data?.map((c) => (
              <option key={c._id} value={c._id}>{categoryLabel(c)}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-semibold">
          Заголовок
          <input name="title" required minLength={3} maxLength={120} defaultValue={initial?.title} className={cn(FIELD, "mt-1")} />
        </label>
        <label className="block text-sm font-semibold">
          Описание <span className="font-medium text-ink-500">(необязательно)</span>
          <textarea name="description" maxLength={2000} rows={4} defaultValue={initial?.description} className="mt-1 w-full rounded-control border border-ink-200 p-3 text-sm focus:border-brand-500 focus:outline-none" />
        </label>
        <label className="block text-sm font-semibold">
          Срок показа, дней
          <input name="durationDays" type="number" min={1} max={30} defaultValue={initial?.durationDays ?? 14} className={cn(FIELD, "mt-1 w-32")} />
        </label>

        {error != null && (
          <Alert>
            {details.length ? details.join("; ") : error instanceof Error && !("status" in error) ? error.message : errorMessage(error)}
            {expired && (
              <button type="button" onClick={onRestart} className="mt-1 block font-semibold underline">
                Начать заново
              </button>
            )}
          </Alert>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={pending || !categories.data}>
          {pending ? "Загружаем…" : "Далее: разместить камерой"}
        </Button>
      </form>
      <button type="button" onClick={onRestart} className="mt-4 text-sm font-semibold text-ink-500 hover:text-ink-900">
        Отменить публикацию
      </button>
      {categories.error != null && <ErrorState error={categories.error} onRetry={categories.reload} className="mt-4" />}
    </Card>
  );
}

// ───────────── Шаг 4: статус модерации ─────────────
function DoneStep({ ad, onAgain }: { ad: Advertisement; onAgain: () => void }) {
  return (
    <Card title={ad.status === "active" ? "Объявление опубликовано" : "Объявление отправлено на модерацию"}>
      <div className="flex items-center gap-3">
        <StatusBadge status={ad.status} />
        <span className="truncate font-bold">{ad.title}</span>
      </div>
      <p className="mt-3 text-sm text-ink-500">
        {ad.status === "pending"
          ? "Модератор проверит объявление. После одобрения оно появится на карте; статус виден в профиле."
          : "Объявление уже на карте."}
      </p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <ButtonLink href={`/ads/${ad._id}`}>Открыть объявление</ButtonLink>
        <ButtonLink href="/profile" variant="outline">Мои объявления</ButtonLink>
        <Button variant="ghost" onClick={onAgain}>Разместить ещё</Button>
      </div>
    </Card>
  );
}
