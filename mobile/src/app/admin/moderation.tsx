import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { approveAdvertisement, listPendingAdvertisements, type PendingAdvertisement, rejectAdvertisement } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, Info, parts } from "@/components/admin/parts";
import { Button, Card, Field, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { categoryName, placeName, useI18n } from "@/i18n";
import { radius, themed, useTheme } from "@/theme";

const REASON_MIN = 3;
const REASON_MAX = 500;

type Action = "approve" | "reject";

const lines = (...rows: (string | false | undefined | null)[]) => rows.filter(Boolean).join("\n");

function Moderation() {
  const i18n = useI18n();
  const { t } = i18n;
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { user: me } = useAuth();
  const q = usePagedQuery("admin:ads", listPendingAdvertisements);
  const [target, setTarget] = useState<{ ad: PendingAdvertisement; action: Action } | null>(null);
  const [reason, setReason] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);

  const open = (ad: PendingAdvertisement, action: Action) => {
    setReason("");
    setFlash(null);
    setTarget({ ad, action });
  };

  const confirm = async () => {
    if (!target) return;
    const { ad, action } = target;
    if (action === "approve") await approveAdvertisement(ad._id);
    else await rejectAdvertisement(ad._id, reason.trim());
    setTarget(null);
    setFlash(t(action === "approve" ? "mod.approved" : "mod.rejected", { title: ad.title }));
    q.refetch();
  };

  const card = (ad: PendingAdvertisement) => {
    const photos = [
      { label: t("title.ad"), url: ad.imageUrl },
      { label: t("mod.sitePhoto"), url: ad.captureImage?.url },
    ].filter((p): p is { label: string; url: string } => !!p.url);
    const { user: author, captureMetadata: gps, autoModeration: auto } = ad;
    const mine = !!me && author?._id === me._id;
    const meters = (m: number) => t("unit.meters", { n: Math.round(m) });

    return (
      <Card style={{ gap: 12 }}>
        <View style={parts.row}>
          <Badge tone="brand" text={ad.category ? categoryName(t, ad.category) : t("category.none")} />
          <Badge text={t(`adType.${ad.type}`)} />
          <T v="caption">
            {i18n.date(ad.createdAt)} · {t("common.days", { n: ad.durationDays })}
          </T>
        </View>
        {photos.length > 0 && (
          <View style={parts.actions}>
            {photos.map((p) => (
              <Pressable key={p.label} accessibilityRole="imagebutton" accessibilityLabel={t("mod.enlarge", { name: p.label })} onPress={() => setPhoto(p.url)} style={{ flex: 1, gap: 4 }}>
                <Image source={{ uri: p.url }} style={styles.photo} contentFit="contain" recyclingKey={p.url} />
                <T v="caption">{p.label}</T>
              </Pressable>
            ))}
          </View>
        )}
        <T v="title">{ad.title}</T>
        <T style={{ color: colors.ink700 }}>{ad.description || t("mod.noDescription")}</T>
        <View style={{ gap: 6 }}>
          <Info label={t("ad.author")}>
            {author ? lines(`${author.name} @${author.username}`, author.email, `${t("admin.reputationValue", { n: author.reputationScore ?? 0 })}${author.isBlocked ? ` · ${t("admin.accessBlocked")}` : ""}`) : "—"}
          </Info>
          <Info label={t("ad.place")}>{[ad.location && placeName(t, ad.location.name), ad.location?.address].filter(Boolean).join(", ") || "—"}</Info>
          {gps && (
            <Info label="GPS">
              {lines(`±${meters(gps.accuracy)}${gps.distanceMeters === undefined ? "" : ` · ${t("mod.toPoint", { distance: meters(gps.distanceMeters) })}`}`, i18n.dateTime(gps.capturedAt))}
            </Info>
          )}
          {auto && (
            <Info label={t("mod.auto")}>
              {lines(t(`mod.${auto.verdict}`), !!auto.matchedTerms?.length && t("mod.matches", { list: auto.matchedTerms.join(", ") }), !!auto.reasons?.length && t("mod.reasons", { list: auto.reasons.join(", ") }))}
            </Info>
          )}
        </View>
        {mine && <T v="caption">{t("mod.own")}</T>}
        <View style={parts.actions}>
          <Button title={t("admin.approve")} disabled={mine} style={parts.grow} onPress={() => open(ad, "approve")} />
          <Button title={t("admin.reject")} variant="danger" style={parts.grow} onPress={() => open(ad, "reject")} />
        </View>
        <Button title={t("publish.openAd")} icon="eye-outline" variant="ghost" onPress={() => router.push({ pathname: "/ads/[id]", params: { id: ad._id } })} />
      </Card>
    );
  };

  const rejecting = target?.action === "reject";
  return (
    <>
      <AdminList query={q} renderItem={card} flash={flash} empty={{ icon: "checkmark-done-outline", title: t("admin.queueEmpty"), text: t("mod.empty") }} />
      {target && (
        <ConfirmSheet
          title={rejecting ? t("mod.rejectTitle") : t("mod.approveTitle")}
          text={rejecting ? t("mod.rejectText", { title: target.ad.title }) : t("mod.approveText", { title: target.ad.title })}
          confirmTitle={rejecting ? t("admin.reject") : t("mod.approveConfirm")}
          danger={rejecting}
          disabled={rejecting && reason.trim().length < REASON_MIN}
          onConfirm={confirm}
          onError={q.refetch}
          onClose={() => setTarget(null)}
        >
          {rejecting && (
            <>
              <Field label={t("mod.rejectReason")} value={reason} onChangeText={setReason} maxLength={REASON_MAX} multiline style={parts.area} placeholder={t("mod.reasonExample")} />
              <T v="caption">
                {t("mod.reasonHint", { min: REASON_MIN, max: REASON_MAX, now: reason.trim().length })}
              </T>
            </>
          )}
        </ConfirmSheet>
      )}
      <Modal visible={!!photo} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setPhoto(null)}>
        <View style={styles.viewer}>
          {photo && <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="contain" />}
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} hitSlop={10} onPress={() => setPhoto(null)} style={[styles.close, { top: insets.top + 8 }]}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

export default function AdminModerationScreen() {
  return (
    <AdminGuard>
      <Moderation />
    </AdminGuard>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    photo: { width: "100%", aspectRatio: 3 / 4, borderRadius: radius.md, backgroundColor: colors.ink50 },
    viewer: { flex: 1, backgroundColor: "#000" },
    close: { position: "absolute", right: 12, width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  }),
);
