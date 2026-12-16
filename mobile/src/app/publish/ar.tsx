import { Ionicons } from "@expo/vector-icons";
import { isARSupportedOnDevice, requestRequiredPermissions, ViroARSceneNavigator, type ViroARSessionError } from "@reactvision/react-viro";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createAdvertisement, uploadCapture } from "@/api/services";
import { Button, EmptyState, T } from "@/components/ui";
import { canCapture, initialPlacement, type PlacementState, placementHint } from "@/features/ar/placement";
import { type TakeScreenshot, WallScene, type WallSceneBridge } from "@/features/ar/WallScene";
import { usePublish } from "@/features/publish/PublishContext";
import { GPS_MESSAGES, useGps } from "@/hooks/useGps";
import { WEB_URL } from "@/lib/config";
import { errorMessage } from "@/lib/errors";
import { toUploadJpeg } from "@/lib/image";
import { colors, fonts, radius } from "@/theme";

type Support = "checking" | "supported" | "unsupported" | "needsArcore";
type Camera = "checking" | "granted" | "denied";

const askCamera = (): Promise<Camera> =>
  requestRequiredPermissions(["camera"])
    .then((r) => (r.camera ? "granted" : "denied") as Camera)
    .catch(() => "denied" as Camera);

/** Проверка поддержки AR. ARCore может отвечать «проверяется» — повторяем несколько раз. */
async function checkArSupport(): Promise<Support> {
  for (let i = 0; i < 6; i++) {
    try {
      const r = await isARSupportedOnDevice();
      return r.isARSupported ? "supported" : "unsupported";
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (/TRANSIENT|CHECKING|Unknown/i.test(msg)) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      if (/NOT_INSTALLED|APK_TOO_OLD|NEEDS_UPDATE/i.test(msg)) return "needsArcore";
      return "unsupported";
    }
  }
  return "unsupported";
}

/**
 * Шаг 2: настоящее AR-размещение.
 * Камера и AR-сессия работают только пока экран в фокусе и приложение активно —
 * при уходе в фон или с экрана навигатор размонтируется и ресурсы ARKit/ARCore освобождаются.
 */
export default function ArPlacementScreen() {
  const insets = useSafeAreaInsets();
  const { session, draft, setCreated } = usePublish();

  const [support, setSupport] = useState<Support>("checking");
  const [camera, setCamera] = useState<Camera>("checking");
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [arKey, setArKey] = useState(0);

  // Состояние размещения и снимок привязаны к конкретному запуску AR-сессии (bridge):
  // после перезапуска камеры данные прошлой сессии не используются.
  const [tagged, setTagged] = useState<{ bridge: WallSceneBridge | null; s: PlacementState }>({ bridge: null, s: initialPlacement });
  const [shot, setShot] = useState<{ bridge: WallSceneBridge; take: TakeScreenshot } | null>(null);
  const [busy, setBusy] = useState<null | "capture" | "upload" | "create">(null);
  const [error, setError] = useState<string | null>(null);

  const arRunning = support === "supported" && camera === "granted" && focused && appActive && !sessionError;
  const gps = useGps(focused && appActive);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    let active = true;
    checkArSupport().then((s) => active && setSupport(s));
    return () => {
      active = false;
    };
  }, []);

  // Запрос разрешения камеры после проверки AR и при возвращении в приложение (например, из настроек)
  const cameraDenied = camera === "denied";
  useEffect(() => {
    if (support !== "supported" || !appActive) return;
    let active = true;
    askCamera().then((c) => active && setCamera(c));
    return () => {
      active = false;
    };
    // cameraDenied — чтобы после отказа проверка повторялась при возвращении из настроек
  }, [support, appActive, cameraDenied]);

  // Новый bridge на каждый запуск AR (смена фокуса, фон, перезапуск камеры)
  const runId = arRunning ? arKey : -1;
  const bridge = useMemo<WallSceneBridge>(() => {
    const b: WallSceneBridge = {
      title: draft?.title ?? "",
      contentUri: draft?.contentUri,
      onPlacement: (s) => setTagged({ bridge: b, s }),
      onScreenshotReady: (take) => setShot({ bridge: b, take }),
    };
    return b;
    // runId пересоздаёт bridge при каждом запуске AR-сессии
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.title, draft?.contentUri, runId]);
  const placement = arRunning && tagged.bridge === bridge ? tagged.s : initialPlacement;

  const onSessionError = (e: ViroARSessionError) => {
    if (e.error === "CAMERA_PERMISSIONS_NOT_GRANTED") return setCamera("denied");
    if (e.error === "ARCORE_NOT_INSTALLED" || e.error === "ARCORE_NEEDS_UPDATE" || e.error === "ARCORE_USER_DECLINED_INSTALL") return setSupport("needsArcore");
    if (e.error === "AR_NOT_SUPPORTED" || e.error === "ARCORE_NOT_SUPPORTED") return setSupport("unsupported");
    setSessionError("Не удалось запустить камеру AR. Попробуйте ещё раз.");
  };

  const gpsFix = gps.currentFix();
  const gpsOk = !!gpsFix && !gpsFix.mocked;
  const captureEnabled = arRunning && placement.status === "ready" && gpsOk && !busy && !!session && !!draft;

  const capture = async () => {
    // Повторная проверка в момент нажатия: только по свежему состоянию AR и GPS
    const fix = gps.currentFix();
    const shotFn = shot;
    if (captureEnabled && !canCapture(placement, Date.now())) return setError("Наведите камеру на листок и попробуйте ещё раз.");
    if (!arRunning || tagged.bridge !== bridge || !canCapture(tagged.s, Date.now()) || !fix || fix.mocked || !shotFn || shotFn.bridge !== bridge || !session || !draft) return;
    setError(null);
    setBusy("capture");
    try {
      const capturedAt = new Date().toISOString();
      const shot = await shotFn.take(`tezelon_${Date.now()}`, false);
      if (!shot?.success || !shot.url) throw new Error("screenshot");
      const jpeg = await toUploadJpeg(shot.url, 2048);

      setBusy("upload");
      await uploadCapture(session._id, jpeg, { capturedAt, latitude: fix.latitude, longitude: fix.longitude, accuracy: fix.accuracy });

      setBusy("create");
      const ad = await createAdvertisement({
        publicationSessionId: session._id,
        title: draft.title,
        description: draft.description || undefined,
        categoryId: draft.categoryId,
        type: draft.type,
        durationDays: draft.durationDays,
      });
      setCreated(ad);
      router.replace("/publish/done");
    } catch (e) {
      setError(e instanceof Error && e.message === "screenshot" ? "Не удалось сделать снимок. Попробуйте ещё раз." : errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const close = () => router.back();

  if (!session || !draft) {
    return <EmptyState icon="alert-circle-outline" title="Сначала заполните объявление" action={{ title: "Назад", onPress: close }} />;
  }

  // ───── Устройство без AR: не имитируем AR обычной камерой ─────
  if (support === "unsupported" || support === "needsArcore") {
    return (
      <View style={[styles.fill, { backgroundColor: colors.canvas, paddingTop: insets.top, paddingBottom: insets.bottom + 16, paddingHorizontal: 16 }]}>
        <EmptyState
          icon="phone-portrait-outline"
          title={support === "needsArcore" ? "Нужны сервисы Google Play для AR" : "Устройство не поддерживает AR"}
          text={
            support === "needsArcore"
              ? "Установите или обновите «Сервисы Google Play для AR» и вернитесь в приложение."
              : "Для размещения в приложении нужен телефон с ARCore (Android) или ARKit (iPhone). Разместить объявление можно на сайте TezElon — там снимок делается обычной камерой."
          }
        />
        <View style={{ gap: 10 }}>
          {support === "needsArcore" ? (
            <Button title="Открыть Google Play" onPress={() => Linking.openURL("market://details?id=com.google.ar.core").catch(() => Linking.openURL("https://play.google.com/store/apps/details?id=com.google.ar.core"))} />
          ) : (
            <Button title="Открыть сайт" icon="globe-outline" onPress={() => Linking.openURL(`${WEB_URL}/publish`)} />
          )}
          <Button title="Назад" variant="secondary" onPress={close} />
        </View>
      </View>
    );
  }

  if (camera === "denied") {
    return (
      <View style={[styles.fill, { backgroundColor: colors.canvas, paddingTop: insets.top, paddingBottom: insets.bottom + 16, paddingHorizontal: 16 }]}>
        <EmptyState icon="camera-outline" title="Нет доступа к камере" text="Камера нужна, чтобы найти стену и разместить на ней объявление." />
        <View style={{ gap: 10 }}>
          <Button title="Открыть настройки" onPress={() => Linking.openSettings()} />
          <Button title="Назад" variant="secondary" onPress={close} />
        </View>
      </View>
    );
  }

  const ok = placement.status === "ready";
  const hint = sessionError ?? placementHint(placement);
  const gpsText =
    gps.status === "ready" && gpsFix?.mocked
      ? "Включено фиктивное местоположение. Отключите его, чтобы разместить объявление."
      : gps.status === "ready"
        ? `GPS: точность ${Math.round(gps.fix?.accuracy ?? 0)} м`
        : gps.status === "weak"
          ? `${GPS_MESSAGES.weak} Сейчас: ${Math.round(gps.fix?.accuracy ?? 0)} м`
          : GPS_MESSAGES[gps.status];

  return (
    <View style={[styles.fill, { backgroundColor: "#000" }]}>
      {arRunning ? (
        <ViroARSceneNavigator
          key={arKey}
          style={styles.fill}
          autofocus
          initialScene={{ scene: WallScene as unknown as () => React.JSX.Element }}
          viroAppProps={{ bridge }}
          onARSessionError={onSessionError}
        />
      ) : (
        <View style={[styles.fill, { alignItems: "center", justifyContent: "center" }]}>
          <ActivityIndicator color="#fff" />
        </View>
      )}

      {/* Верх: закрыть + подсказка */}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <Pressable accessibilityLabel="Назад" onPress={close} style={styles.round} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </Pressable>
        <View style={[styles.hint, { borderColor: ok ? colors.arOk : colors.arBad }]}>
          <View style={[styles.dot, { backgroundColor: ok ? colors.arOk : colors.arBad }]} />
          <T style={styles.hintText}>{hint}</T>
        </View>
      </View>

      {/* Низ: GPS, ошибки, кнопка съёмки */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.gps}>
          <Ionicons name={gpsOk ? "location" : "location-outline"} size={16} color={gpsOk ? colors.arOk : "#fbbf24"} />
          <T style={styles.gpsText}>{gpsText}</T>
          {(gps.status === "denied" || gps.status === "disabled") && (
            <Pressable onPress={() => (gps.status === "denied" && !gps.canAskAgain ? Linking.openSettings() : gps.retry())} hitSlop={8}>
              <T style={[styles.gpsText, { color: "#86efac", fontFamily: fonts.bold }]}>{gps.status === "denied" && !gps.canAskAgain ? "Настройки" : "Повторить"}</T>
            </Pressable>
          )}
        </View>
        {placement.distance !== null && (
          <T style={styles.gpsText}>
            До стены: {placement.distance < 1 ? `${Math.round(placement.distance * 100)} см` : `${placement.distance.toFixed(1).replace(".", ",")} м`} · нужно не дальше 1 м
          </T>
        )}
        {error && (
          <View style={styles.error}>
            <T style={{ color: "#fff" }}>{error}</T>
          </View>
        )}
        {sessionError ? (
          <Button
            title="Перезапустить камеру"
            onPress={() => {
              setSessionError(null);
              setArKey((k) => k + 1);
            }}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Разместить объявление"
            accessibilityState={{ disabled: !captureEnabled }}
            disabled={!captureEnabled}
            onPress={capture}
            style={[styles.shutter, { borderColor: captureEnabled ? colors.arOk : "rgba(255,255,255,0.5)", opacity: captureEnabled ? 1 : 0.6 }]}
          >
            {busy ? <ActivityIndicator color="#fff" /> : <View style={[styles.shutterInner, { backgroundColor: captureEnabled ? colors.arOk : "rgba(255,255,255,0.35)" }]} />}
          </Pressable>
        )}
        <T style={[styles.gpsText, { textAlign: "center" }]}>
          {busy === "upload" ? "Проверяем местоположение и загружаем снимок…" : busy === "create" ? "Создаём объявление…" : busy === "capture" ? "Снимаем…" : "Снимок станет фото размещения для модерации"}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { position: "absolute", left: 0, right: 0, top: 0, paddingHorizontal: 12, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  hint: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.lg, backgroundColor: "rgba(0,0,0,0.55)", borderWidth: 1.5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  hintText: { color: "#fff", fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, flex: 1 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, gap: 10, alignItems: "center", backgroundColor: "rgba(0,0,0,0.35)", paddingTop: 12 },
  gps: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "center" },
  gpsText: { color: "rgba(255,255,255,0.9)", fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  error: { alignSelf: "stretch", backgroundColor: "rgba(220,61,67,0.9)", borderRadius: radius.md, padding: 12 },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, alignItems: "center", justifyContent: "center" },
  shutterInner: { width: 60, height: 60, borderRadius: 30 },
});
