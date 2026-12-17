import * as Location from "expo-location";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AppState } from "react-native";
import { askToEnableLocation, getLocationAccess } from "@/features/location/access";
import { betterFix, type GpsFix, isFresh, MAX_FIX_AGE_MS, toFix } from "@/features/location/fix";

/**
 * Определение местоположения для карты: короткая серия измерений, из которой берётся самое точное свежее.
 * - searching — координат ещё нет;        - refining — есть, уточняем;
 * - done      — точность достаточная;     - weak     — лучше определить не удалось, показываем погрешность;
 * - limited   — разрешено только приблизительное местоположение;
 * - denied / disabled / failed — координат нет, карта остаётся на месте.
 */
export type LocateStatus = "idle" | "searching" | "refining" | "done" | "weak" | "limited" | "denied" | "disabled" | "failed";

interface LocateState {
  status: LocateStatus;
  /** Погрешность лучшего измерения, м */
  accuracy: number;
  canAskAgain: boolean;
}

/** С такой точностью дальше не уточняем */
const TARGET_ACCURACY = 15;
/** Хуже этого честно сообщаем о низкой точности */
const WEAK_ACCURACY = 50;
const TIMEOUT_MS = 20_000;
const HIDE_DONE_MS = 5_000;
const LAST_KNOWN_ACCURACY = 100;

const IDLE: LocateState = { status: "idle", accuracy: 0, canAskAgain: true };

/** onFix вызывается для каждого более точного свежего измерения; requested — это первый ответ на нажатие кнопки. */
export function useLocateMe(focused: boolean, onFix: (fix: GpsFix, requested: boolean) => void) {
  const [state, setState] = useState<LocateState>(IDLE);
  const [granted, setGranted] = useState(false);
  const cancelRun = useRef<(() => void) | null>(null);
  const emit = useRef(onFix);
  useEffect(() => {
    emit.current = onFix;
  }, [onFix]);

  /** ask — пользователь нажал кнопку: можно показать системные запросы. Без ask отказ не показываем. */
  const run = useCallback(async (ask: boolean) => {
    cancelRun.current?.();
    let over = false;
    let best: GpsFix | null = null;
    let sub: Location.LocationSubscription | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const stop = () => {
      over = true;
      clearTimeout(timer);
      sub?.remove();
      if (cancelRun.current === stop) cancelRun.current = null;
    };
    const finish = (status: LocateStatus, canAskAgain = true) => {
      if (over) return;
      stop();
      setState({ status, accuracy: best?.accuracy ?? 0, canAskAgain });
    };
    cancelRun.current = stop;

    try {
      let access = await getLocationAccess(ask);
      if (over) return;
      if (access.state === "disabled" && ask) {
        await askToEnableLocation();
        access = await getLocationAccess(false);
        if (over) return;
      }
      setGranted(access.state !== "denied");
      if (access.state === "denied") return finish(ask ? "denied" : "idle", access.canAskAgain);
      if (access.state === "disabled") return finish("disabled");
      const limited = access.state === "limited";
      setState({ ...IDLE, status: "searching" });

      const accept = (p: Location.LocationObject) => {
        const fix = toFix(p);
        // Кэшированные координаты ОС не выдаём за текущие
        if (over || !isFresh(fix, Date.now())) return;
        const next = betterFix(best, fix, Date.now());
        if (next === best) return;
        const first = best === null;
        best = next;
        emit.current(next, ask && first);
        if (limited) finish("limited", access.canAskAgain);
        else if (next.accuracy <= TARGET_ACCURACY) finish("done");
        else setState({ status: "refining", accuracy: next.accuracy, canAskAgain: true });
      };

      timer = setTimeout(() => finish(best ? (best.accuracy <= WEAK_ACCURACY ? "done" : "weak") : "failed"), TIMEOUT_MS);
      const last = limited ? null : await Location.getLastKnownPositionAsync({ maxAge: MAX_FIX_AGE_MS, requiredAccuracy: LAST_KNOWN_ACCURACY }).catch(() => null);
      if (last) accept(last);
      if (over) return;
      const watch = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Highest, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: false }, accept, () => undefined);
      if (over) watch.remove();
      else sub = watch;
    } catch {
      finish("failed");
    }
  }, []);

  // Открытие карты: если доступ уже дан — определяем место без системного запроса; уход с карты останавливает GPS
  useEffect(() => {
    if (!focused) return;
    // run меняет состояние только после первого await, не синхронно в эффекте
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void run(false);
    return () => {
      cancelRun.current?.();
      setState(IDLE);
    };
  }, [focused, run]);

  const locate = useCallback(() => {
    setState({ ...IDLE, status: "searching" });
    void run(true);
  }, [run]);

  // Возвращение из фона или настроек: доступ и службы могли измениться. Идущее определение (или системный запрос) не трогаем
  const resume = useEffectEvent(async () => {
    if (cancelRun.current) return;
    const unfinished = state.status !== "idle" && state.status !== "done";
    const access = await getLocationAccess(false).catch(() => null);
    if (!access || cancelRun.current) return;
    const allowed = access.state !== "denied";
    if (allowed && (unfinished || !granted)) return void run(false);
    setGranted(allowed);
  });
  useEffect(() => {
    if (!focused) return;
    const listener = AppState.addEventListener("change", (s) => {
      if (s === "active") void resume();
    });
    return () => listener.remove();
  }, [focused]);

  useEffect(() => {
    if (state.status !== "done") return;
    const t = setTimeout(() => setState(IDLE), HIDE_DONE_MS);
    return () => clearTimeout(t);
  }, [state]);

  return { ...state, granted, locate };
}
