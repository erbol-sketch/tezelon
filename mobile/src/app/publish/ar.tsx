import { Ionicons } from "@expo/vector-icons";
import { isARSupportedOnDevice, requestRequiredPermissions, ViroARSceneNavigator, type ViroARSessionError } from "@reactvision/react-viro";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createAdvertisement, uploadCapture } from "@/api/services";
import { Button, EmptyState, T } from "@/components/ui";
import { BalancePill, InsufficientFundsCard } from "@/components/wallet";
import { AimGhost } from "@/features/ar/AimGhost";
import { canCapture, initialPlacement, type PlacementState, placementHint } from "@/features/ar/placement";
import { type TakeScreenshot, WallScene, type WallSceneBridge } from "@/features/ar/WallScene";
import { usePublish } from "@/features/publish/PublishContext";
import { useGps } from "@/hooks/useGps";
import { useWallet } from "@/hooks/useWallet";
import { errorMessage, type MessageKey, useI18n } from "@/i18n";
import { type InsufficientFunds, insufficientFunds } from "@/i18n/shared/wallet";
import { MAX_GPS_ACCURACY_METERS, WEB_URL } from "@/lib/config";
import { toUploadJpeg } from "@/lib/image";
import { fonts, radius, useTheme } from "@/theme";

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
  const i18n = useI18n();
  const { t } = i18n;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { session, draft, setCreated } = usePublish();

  const [support, setSupport] = useState<Support>("checking");
  const [camera, setCamera] = useState<Camera>("checking");
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [sessionError, setSessionError] = useState<MessageKey | null>(null);
  const [arKey, setArKey] = useState(0);

  // Состояние размещения и снимок привязаны к конкретному запуску AR-сессии (bridge):
  // после перезапуска камеры данные прошлой сессии не используются.
  const [tagged, setTagged] = useState<{ bridge: WallSceneBridge | null; s: PlacementState }>({ bridge: null, s: initialPlacement });
  const [shot, setShot] = useState<{ bridge: WallSceneBridge; take: TakeScreenshot } | null>(null);
  const [verifier, setVerifier] = useState<{ bridge: WallSceneBridge; verify: () => Promise<PlacementState> } | null>(null);
  const [onWall, setOnWall] = useState<{ bridge: WallSceneBridge | null; v: boolean }>({ bridge: null, v: false });
  const [busy, setBusy] = useState<null | "capture" | "upload" | "create">(null);
  const [error, setError] = useState<string | null>(null);
  // Снимок уже проверен, но на балансе не хватило денег: после пополнения публикуем без повторной съёмки
  const [unpaid, setUnpaid] = useState<InsufficientFunds | null>(null);

  const arRunning = support === "supported" && camera === "granted" && focused && appActive && !sessionError;
  const gps = useGps(focused && appActive);
  const wallet = useWallet();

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
      onVerifyReady: (verify) => setVerifier({ bridge: b, verify }),
      onFlyerVisible: (v) => setOnWall({ bridge: b, v }),
    };
    return b;
    // runId пересоздаёт bridge при каждом запуске AR-сессии
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.title, draft?.contentUri, runId]);
  const placement = arRunning && tagged.bridge === bridge ? tagged.s : initialPlacement;
  const flyerOnWall = arRunning && onWall.bridge === bridge && onWall.v;

  const onSessionError = (e: ViroARSessionError) => {
    if (e.error === "CAMERA_PERMISSIONS_NOT_GRANTED") return setCamera("denied");
    if (e.error === "ARCORE_NOT_INSTALLED" || e.error === "ARCORE_NEEDS_UPDATE" || e.error === "ARCORE_USER_DECLINED_INSTALL") return setSupport("needsArcore");
    if (e.error === "AR_NOT_SUPPORTED" || e.error === "ARCORE_NOT_SUPPORTED") return setSupport("unsupported");
    setSessionError("ar.cameraFailed");
  };

  const gpsOk = gps.status === "ready" && !gps.fix?.mocked;
  // Единое условие для рамки в сцене, подсказки и кнопки: зелёный цвет означает, что снять можно прямо сейчас
  const ok = arRunning && placement.status === "ready" && gpsOk;
  // Тот же объект между перерисовками экрана (≈10 раз в секунду): навигатор не передаёт его в native заново
  const appProps = useMemo(() => ({ bridge, allowed: gpsOk }), [bridge, gpsOk]);
  const captureEnabled = ok && !busy && !!session && !!draft;

  /** Создание объявления; стоимость списывает backend. Нехватка средств — не ошибка съёмки. */
  const publishNow = async () => {
    if (!session || !draft) return;
    setBusy("create");
    try {
      const ad = await createAdvertisement({
        publicationSessionId: session._id,
        title: draft.title,
        description: draft.description || undefined,
        categoryId: draft.categoryId,
        type: draft.type,
        durationDays: draft.durationDays,
      });
      setUnpaid(null);
      setCreated(ad);
      router.replace("/publish/done");
    } catch (e) {
      const lack = insufficientFunds(e);
      if (!lack) throw e;
      setUnpaid(lack);
    }
  };

  const capture = async () => {
    if (!captureEnabled || shot?.bridge !== bridge || verifier?.bridge !== bridge) return;
    setError(null);
    setBusy("capture");
    try {
      // Повторная проверка в момент нажатия: свежая поза камеры (телефон всё ещё неподвижен) и самые свежие координаты
      const checked = await verifier.verify();
      if (!canCapture(checked, Date.now())) return setError(t("ar.aimFlyer"));
      const fix = gps.currentFix();
      if (!fix || fix.mocked) return setError(t("ar.waitGps"));

      const capturedAt = new Date().toISOString();
      const photo = await shot.take(`tezelon_${Date.now()}`, false);
      if (!photo?.success || !photo.url) throw new Error("screenshot");
      const jpeg = await toUploadJpeg(photo.url, 2048);

      setBusy("upload");
      await uploadCapture(session._id, jpeg, { capturedAt, latitude: fix.latitude, longitude: fix.longitude, accuracy: fix.accuracy });

      await publishNow();
    } catch (e) {
      setError(e instanceof Error && e.message === "screenshot" ? t("ar.shotFailed") : errorMessage(e, t));
    } finally {
      setBusy(null);
    }
  };

  const retryPublish = async () => {
    if (busy) return;
    setError(null);
    try {
      await publishNow();
    } catch (e) {
      setUnpaid(null);
      setError(errorMessage(e, t));
    } finally {
      setBusy(null);
    }
  };

  const close = () => router.back();

  if (!session || !draft) {
    return <EmptyState icon="alert-circle-outline" title={t("publish.fillFirst")} action={{ title: t("common.back"), onPress: close }} />;
  }

  // ───── Устройство без AR: не имитируем AR обычной камерой ─────
  if (support === "unsupported" || support === "needsArcore") {
    return (
      <View style={[styles.fill, { backgroundColor: colors.canvas, paddingTop: insets.top, paddingBottom: insets.bottom + 16, paddingHorizontal: 16 }]}>
        <EmptyState
          icon="phone-portrait-outline"
          title={support === "needsArcore" ? t("ar.needServices") : t("ar.unsupported")}
          text={
            support === "needsArcore"
              ? t("ar.needServicesText")
              : t("ar.unsupportedText")
          }
        />
        <View style={{ gap: 10 }}>
          {support === "needsArcore" ? (
            <Button title={t("ar.openPlay")} onPress={() => Linking.openURL("market://details?id=com.google.ar.core").catch(() => Linking.openURL("https://play.google.com/store/apps/details?id=com.google.ar.core"))} />
          ) : (
            <Button title={t("ar.openSite")} icon="globe-outline" onPress={() => Linking.openURL(`${WEB_URL}/publish`)} />
          )}
          <Button title={t("common.back")} variant="secondary" onPress={close} />
        </View>
      </View>
    );
  }

  if (camera === "denied") {
    return (
      <View style={[styles.fill, { backgroundColor: colors.canvas, paddingTop: insets.top, paddingBottom: insets.bottom + 16, paddingHorizontal: 16 }]}>
        <EmptyState icon="camera-outline" title={t("ar.noCamera")} text={t("ar.noCameraText")} />
        <View style={{ gap: 10 }}>
          <Button title={t("ar.openSettings")} onPress={() => Linking.openSettings()} />
          <Button title={t("common.back")} variant="secondary" onPress={close} />
        </View>
      </View>
    );
  }

  const hint = t(sessionError ?? (placement.status === "ready" && !gpsOk ? "ar.waitGps" : placementHint(placement)));
  const accuracy = gps.fix && Number.isFinite(gps.fix.accuracy) ? Math.round(gps.fix.accuracy) : null;
  const gpsText =
    gps.status === "ready"
      ? t(gps.fix?.mocked ? "gps.mocked" : "gps.ready", { n: accuracy ?? 0 })
      : gps.status === "weak" && accuracy === null
        ? t("gps.searching")
        : t(`gps.${gps.status}`, { max: MAX_GPS_ACCURACY_METERS, now: accuracy ?? 0 });
  const openSettings = gps.status === "limited" || (gps.status === "denied" && !gps.canAskAgain);

  return (
    <View style={[styles.fill, { backgroundColor: "#000" }]}>
      {arRunning ? (
        <ViroARSceneNavigator
          key={arKey}
          style={styles.fill}
          autofocus
          initialScene={{ scene: WallScene as unknown as () => React.JSX.Element }}
          viroAppProps={appProps}
          onARSessionError={onSessionError}
        />
      ) : (
        <View style={[styles.fill, { alignItems: "center", justifyContent: "center" }]}>
          <ActivityIndicator color="#fff" />
        </View>
      )}

      {/* Пока AR не дал позу камеры — прицел в центре; дальше листовка рисуется в самой AR-сцене */}
      {arRunning && <AimGhost visible={!flyerOnWall} color={colors.arBad} contentUri={draft.contentUri} title={draft.title} />}

      {/* Верх: закрыть + подсказка + баланс. zIndex/elevation — панели всегда над AR-видом и прицелом */}
      <View style={[styles.top, styles.overlay, { paddingTop: insets.top + 8 }]}>
        <Pressable accessibilityLabel={t("common.back")} onPress={close} style={styles.round} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </Pressable>
        <View style={[styles.hint, { borderColor: ok ? colors.arOk : colors.arBad }]}>
          <View style={[styles.dot, { backgroundColor: ok ? colors.arOk : colors.arBad }]} />
          <T style={styles.hintText}>{hint}</T>
        </View>
        <View style={styles.balance}>
          <BalancePill balance={wallet.data?.balance} />
        </View>
      </View>

      {/* Низ: GPS, ошибки, кнопка съёмки */}
      <View style={[styles.bottom, styles.overlay, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.gps}>
          <Ionicons name={gpsOk ? "location" : "location-outline"} size={16} color={gpsOk ? colors.arOk : "#fbbf24"} />
          <T style={styles.gpsText}>{gpsText}</T>
          {(gps.status === "denied" || gps.status === "limited" || gps.status === "disabled" || gps.status === "error") && (
            <Pressable accessibilityRole="button" onPress={() => void (openSettings ? Linking.openSettings() : gps.retry())} hitSlop={8}>
              <T style={[styles.gpsText, { color: "#86efac", fontFamily: fonts.bold }]}>{t(openSettings ? "settings.title" : "common.retry")}</T>
            </Pressable>
          )}
        </View>
        {placement.distance !== null && (
          <T style={styles.gpsText}>
            {t("ar.distance", {
              distance: placement.distance < 1 ? t("unit.centimeters", { n: Math.round(placement.distance * 100) }) : t("unit.meters", { n: i18n.decimal(placement.distance) }),
            })}
          </T>
        )}
        {error && (
          <View style={styles.error}>
            <T style={{ color: "#fff" }}>{error}</T>
          </View>
        )}
        {unpaid ? (
          <InsufficientFundsCard info={unpaid} onRetry={retryPublish} retrying={busy === "create"} />
        ) : sessionError ? (
          <Button
            title={t("ar.restartCamera")}
            onPress={() => {
              setSessionError(null);
              setArKey((k) => k + 1);
            }}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.postAd")}
            accessibilityState={{ disabled: !captureEnabled }}
            disabled={!captureEnabled}
            onPress={capture}
            style={[styles.shutter, { borderColor: captureEnabled ? colors.arOk : "rgba(255,255,255,0.5)", opacity: captureEnabled ? 1 : 0.6 }]}
          >
            {busy ? <ActivityIndicator color="#fff" /> : <View style={[styles.shutterInner, { backgroundColor: captureEnabled ? colors.arOk : "rgba(255,255,255,0.35)" }]} />}
          </Pressable>
        )}
        <T style={[styles.gpsText, { textAlign: "center" }]}>
          {busy === "upload" ? t("ar.uploading") : busy === "create" ? t("ar.creating") : busy === "capture" ? t("ar.shooting") : t("ar.shotNote")}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  overlay: { zIndex: 10, elevation: 10 },
  balance: { height: 44, justifyContent: "center" },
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
