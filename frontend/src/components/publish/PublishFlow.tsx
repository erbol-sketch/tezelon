"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { StatusBadge } from "@/components/ads/StatusBadge";
import { AuthForm } from "@/components/auth/AuthForm";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert, ErrorState } from "@/components/ui/States";
import { BalancePill, InsufficientFundsNotice, useWallet } from "@/components/wallet/WalletParts";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import { categoryName, errorMessage, fieldErrors, isPublicationExpired, LocalizedError, type MessageKey, placeName } from "@/i18n/shared";
import { cn } from "@/lib/cn";
import { GROUP_MAX_GPS_ACCURACY_METERS, GROUP_RADIUS_METERS } from "@/lib/config";
import { AD_TYPES } from "@/lib/format";
import { getPosition } from "@/lib/geolocation";
import { getCategories } from "@/services/categories.service";
import { getLocation, listNearbyGroups } from "@/services/locations.service";
import { cancelPublication, startPublication, uploadContent } from "@/services/publication.service";
import { getWallet } from "@/services/wallet.service";
import type { AdType, Advertisement, Location, PublicationSession } from "@/types/domain";
import { PlacementStep, type AdDraft } from "./PlacementStep";
import { type DraftFields, type PublishPlace, type PublishStep, readPublishMemory, rememberDraftFields, writePublishMemory } from "./publishMemory";

type Step = PublishStep;
const STEPS: Array<{ id: Step; label: MessageKey }> = [
  { id: "place", label: "ad.place" },
  { id: "details", label: "title.ad" },
  { id: "placement", label: "publish.stepPlacement" },
  { id: "done", label: "publish.stepModeration" },
];
const NEEDS_IMAGE: AdType[] = ["photo"];
const MAX_UPLOAD = 5 * 1024 * 1024;
const FIELD = "h-11 w-full rounded-control border border-ink-200 bg-surface px-3 text-sm focus:border-brand-500 focus:outline-none";

/** Куда публикуем: группа (по местоположению, без locationId) или одобренная поверхность (старый сценарий). */
type Place = PublishPlace;

const noSubscription = () => () => {};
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
  const { t } = useI18n();
  // Блок приходит потоком и оживает, когда вход уже восстановлен: первый рендер должен совпасть с разметкой сервера
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false);
  const auth = useAuth();
  const status = hydrated ? auth.status : "anonymous";
  const userId = auth.user?._id;
  // Возврат со страницы пополнения: тот же шаг и те же данные (память вкладки, только для этого пользователя)
  const [saved] = useState(() => readPublishMemory(userId));
  const [step, setStep] = useState<Step>(saved?.step ?? "place");
  const [place, setPlace] = useState<Place | null>(saved?.place ?? null);
  const [session, setSession] = useState<PublicationSession | null>(saved?.session ?? null);
  const [draft, setDraft] = useState<AdDraft | null>(saved?.draft ?? null);
  const [created, setCreated] = useState<Advertisement | null>(saved?.created ?? null);
  const wallet = useWallet();
  useEffect(() => {
    if (!userId) return;
    writePublishMemory(step === "done" || step === "place" ? null : { userId, step, place, session, draft, created });
  }, [userId, step, place, session, draft, created]);

  if (status === "loading") return <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />;
  if (status === "anonymous") {
    return (
      <div className="mx-auto max-w-md rounded-card border border-ink-200 bg-surface p-5 shadow-card sm:p-8">
        <h2 className="mb-1 text-lg font-extrabold">{t("publish.signInTitle")}</h2>
        <p className="mb-5 text-sm text-ink-500">{t("publish.onlyUsers")}</p>
        <AuthForm />
      </div>
    );
  }

  const restart = () => {
    writePublishMemory(null);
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
      <div className="flex justify-end">
        <BalancePill balance={wallet.data?.balance} from="/publish" />
      </div>
      <ol className="grid grid-cols-4 gap-2" aria-label={t("publish.stepsLabel")}>
        {STEPS.map((s, i) => {
          const current = STEPS.findIndex((x) => x.id === step);
          return (
            <li key={s.id} aria-current={i === current ? "step" : undefined} className="text-center">
              <div className={cn("h-1.5 rounded-full", i <= current ? "bg-brand-600" : "bg-ink-200")} />
              <span className={cn("mt-1.5 block text-[11px] font-semibold sm:text-xs", i === current ? "text-brand-700" : "text-ink-500")}>{t(s.label)}</span>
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
          fields={draft ? undefined : readPublishMemory(userId)?.fields}
          onFields={(f) => userId && rememberDraftFields(userId, f)}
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
          onVerified={() => setSession((s) => (s ? { ...s, status: "verified" } : s))}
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
  const i18n = useI18n();
  const { t } = i18n;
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
        <Card title={t("publish.presetTitle")}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{placeName(t, presetSurface.name)}</span>
              <span className="block truncate text-xs text-ink-500">
                {t(`surface.${presetSurface.surfaceType}`)} · {presetSurface.address ?? "—"} · {t("publish.presetFree", { n: Math.max(0, presetSurface.availableSlots ?? 0) })}
              </span>
            </span>
            <Button size="sm" onClick={() => void start("surface", { kind: "surface", location: presetSurface }, presetSurface._id)} disabled={starting !== null || (presetSurface.availableSlots ?? 0) <= 0}>
              {starting === "surface" ? t("publish.opening") : t("publish.choose")}
            </Button>
          </div>
        </Card>
      )}

      <Card title={t("publish.groupTitle")}>
        <p className="mb-4 text-sm text-ink-500">
          {t("publish.groupText", { radius: GROUP_RADIUS_METERS })}
        </p>
        {preset.data?.kind === "group" && <div className="mb-4"><Alert tone="info">{t("publish.groupByLocation")}</Alert></div>}

        {/* Местоположение */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-control bg-ink-50 px-3 py-2.5 text-sm">
          <span className="flex items-center gap-2">
            <Icon name="crosshair" size={18} className="text-brand-700" />
            {located.state === "locating" && t("gps.searching")}
            {located.state === "ready" && t("publish.located", { n: Math.round(located.pos.coords.accuracy) })}
            {located.state === "error" && t("publish.notLocated")}
          </span>
          <Button variant="outline" size="sm" onClick={relocate} disabled={located.state === "locating"}>
            {t("common.refresh")}
          </Button>
        </div>
        {located.state === "error" && <Alert>{errorMessage(located.error, t)}</Alert>}
        {lowAccuracy && (
          <div className="mb-4">
            <Alert tone="info">
              {t("publish.lowAccuracy", { now: Math.round(pos!.accuracy), max: GROUP_MAX_GPS_ACCURACY_METERS })}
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
                          <span className="block truncate font-bold">{placeName(t, g.name)}</span>
                          <span className="text-xs text-ink-500">{g.distanceMeters !== undefined ? t("publish.fromYou", { distance: i18n.distance(g.distanceMeters) }) : t("publish.nearby")}</span>
                        </span>
                        {full ? <Badge>{t("publish.groupFull")}</Badge> : <Badge tone="success">{t("publish.groupHasRoom")}</Badge>}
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
                <Button size="lg" className="w-full" onClick={() => void start("group", { kind: "group", title: "place.group" })} disabled={starting !== null}>
                  <Icon name="plus" size={18} /> {starting === "group" ? t("publish.opening") : t("publish.join")}
                </Button>
                <p className="mt-2 text-xs text-ink-500">{t("publish.joinHint")}</p>
              </>
            ) : list.length > 0 ? (
              <Alert>{t("publish.allFull", { radius: GROUP_RADIUS_METERS })}</Alert>
            ) : (
              <>
                <p className="mb-3 text-sm text-ink-700">{t("publish.noGroups", { radius: GROUP_RADIUS_METERS })}</p>
                <Button size="lg" className="w-full" onClick={() => void start("group", { kind: "group", title: "publish.newGroup" })} disabled={starting !== null}>
                  <Icon name="plus" size={18} /> {starting === "group" ? t("publish.opening") : t("publish.createGroup")}
                </Button>
              </>
            )}
          </>
        )}
        {error != null && <div className="mt-4"><Alert>{errorMessage(error, t)}</Alert></div>}
        <p className="mt-4 text-xs text-ink-500">
          {t("publish.noPlace")} <Link href="/map" className="font-semibold text-brand-700">{t("publish.seeMap")}</Link>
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
  fields,
  onFields,
  onNext,
  onRestart,
}: {
  place: Place;
  session: PublicationSession;
  initial: AdDraft | null;
  /** Несохранённые поля формы (возврат со страницы пополнения) */
  fields?: DraftFields;
  onFields: (fields: DraftFields) => void;
  onNext: (draft: AdDraft) => void;
  onRestart: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const categories = useApiQuery("categories", getCategories);
  const start = initial ?? fields;
  const [type, setType] = useState<AdType>(start?.type ?? "virtual_paper");
  const [funds, setFunds] = useState<{ balance: number; price: number; missing: number } | null>(null);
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
    setFunds(null);
    try {
      // Без средств на размещение дальше не идём (окончательно проверяет и списывает backend)
      const w = await getWallet();
      if (w.chargeEnabled && w.balance < w.publicationPrice) {
        setFunds({ balance: w.balance, price: w.publicationPrice, missing: w.publicationPrice - w.balance });
        setPending(false);
        return;
      }
      if (NEEDS_IMAGE.includes(type) && !contentUploaded) {
        if (!(file instanceof File) || file.size === 0) throw new LocalizedError("publish.needImage");
        if (file.size > MAX_UPLOAD) throw new LocalizedError("publish.tooBig");
        await uploadContent(session._id, file);
        uploaded.current = { url: URL.createObjectURL(file) };
        setContentUploaded(true);
      }
      const categoryId = String(f.get("categoryId"));
      const category = categories.data?.find((c) => c._id === categoryId);
      onNext({
        type,
        categoryId,
        categoryName: categoryName(t, category),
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

  const details = fieldErrors(error, t);
  const expired = isPublicationExpired(error);

  return (
    <Card title={t("publish.fillIn")}>
      <Alert tone="info">
        {t("publish.session", { place: place.kind === "group" ? t(place.title) : placeName(t, place.location.name), time: i18n.time(session.expiresAt) })}
      </Alert>
      <form
        onSubmit={onSubmit}
        onChange={(e) => {
          const f = new FormData(e.currentTarget);
          onFields({
            type: (f.get("type") as AdType | null) ?? type,
            categoryId: String(f.get("categoryId") ?? "") || undefined,
            title: String(f.get("title") ?? ""),
            description: String(f.get("description") ?? ""),
            durationDays: Number(f.get("durationDays")) || undefined,
          });
        }}
        className="mt-4 space-y-4"
      >
        <fieldset>
          <legend className="text-sm font-semibold">{t("ad.format")}</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {AD_TYPES.map((v) => (
              <label key={v} className={cn("cursor-pointer rounded-control border px-3 py-2 text-center text-sm font-semibold", type === v ? "border-brand-600 bg-brand-50 text-brand-700" : "border-ink-200")}>
                <input type="radio" name="type" value={v} checked={type === v} onChange={() => setType(v)} className="sr-only" />
                {t(`adType.${v}`)}
              </label>
            ))}
          </div>
        </fieldset>
        {NEEDS_IMAGE.includes(type) && !contentUploaded && (
          <label className="block text-sm font-semibold">
            {t("publish.image")}
            <input name="image" type="file" accept="image/jpeg,image/png,image/webp" required className="mt-1 block w-full text-sm file:mr-3 file:rounded-control file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700" />
            <span className="mt-1 block text-xs font-medium text-ink-500">{t("publish.imageHint")}</span>
          </label>
        )}
        {NEEDS_IMAGE.includes(type) && contentUploaded && <p className="text-sm text-ink-500">{t("publish.imageUploaded")}</p>}
        <label className="block text-sm font-semibold">
          {t("category.one")}
          {/* key: после загрузки категорий defaultValue применяется заново (возврат с шага «Размещение») */}
          <select key={categories.data ? "ready" : "loading"} name="categoryId" required className={cn(FIELD, "mt-1")} disabled={!categories.data} defaultValue={start?.categoryId ?? ""}>
            <option value="" disabled>{categories.loading ? t("common.loading") : t("category.choose")}</option>
            {categories.data?.map((c) => (
              <option key={c._id} value={c._id}>{categoryName(t, c)}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-semibold">
          {t("bc.title")}
          <input name="title" required minLength={3} maxLength={120} defaultValue={start?.title} className={cn(FIELD, "mt-1")} />
        </label>
        <label className="block text-sm font-semibold">
          {t("publish.description")} <span className="font-medium text-ink-500">{t("common.optional")}</span>
          <textarea name="description" maxLength={2000} rows={4} defaultValue={start?.description} className="mt-1 w-full rounded-control border border-ink-200 p-3 text-sm focus:border-brand-500 focus:outline-none" />
        </label>
        <label className="block text-sm font-semibold">
          {t("publish.termDays")}
          <input name="durationDays" type="number" min={1} max={30} defaultValue={start?.durationDays ?? 14} className={cn(FIELD, "mt-1 w-32")} />
        </label>

        {error != null && (
          <Alert>
            {details.length ? details.join("; ") : errorMessage(error, t)}
            {expired && (
              <button type="button" onClick={onRestart} className="mt-1 block font-semibold underline">
                {t("publish.restart")}
              </button>
            )}
          </Alert>
        )}
        {funds && <InsufficientFundsNotice info={funds} from="/publish" />}
        <Button type="submit" size="lg" className="w-full" disabled={pending || !categories.data}>
          {pending ? t("publish.uploading") : t("publish.nextCamera")}
        </Button>
      </form>
      <button type="button" onClick={onRestart} className="mt-4 text-sm font-semibold text-ink-500 hover:text-ink-900">
        {t("publish.cancel")}
      </button>
      {categories.error != null && <ErrorState error={categories.error} onRetry={categories.reload} className="mt-4" />}
    </Card>
  );
}

// ───────────── Шаг 4: статус модерации ─────────────
function DoneStep({ ad, onAgain }: { ad: Advertisement; onAgain: () => void }) {
  const { t } = useI18n();
  return (
    <Card title={ad.status === "active" ? t("publish.publishedTitle") : t("publish.sentTitle")}>
      <div className="flex items-center gap-3">
        <StatusBadge status={ad.status} />
        <span className="truncate font-bold">{ad.title}</span>
      </div>
      <p className="mt-3 text-sm text-ink-500">
        {ad.status === "pending"
          ? t("publish.sentText")
          : t("publish.onMapNow")}
      </p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <ButtonLink href={`/ads/${ad._id}`}>{t("publish.openAd")}</ButtonLink>
        <ButtonLink href="/profile" variant="outline">{t("profile.myAds")}</ButtonLink>
        <Button variant="ghost" onClick={onAgain}>{t("publish.again")}</Button>
      </div>
    </Card>
  );
}
