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
import { categoryLabel } from "@/lib/category";
import { AD_TYPE_LABEL, formatDate, formatDateTime, pluralize } from "@/lib/format";
import { colors, radius } from "@/theme";

const REASON_MIN = 3;
const REASON_MAX = 500;
const VERDICT = { SAFE: "Без замечаний", REVIEW: "Нужна проверка", REJECT: "Рекомендовано отклонить" } as const;

type Action = "approve" | "reject";

const lines = (...rows: (string | false | undefined | null)[]) => rows.filter(Boolean).join("\n");

function Moderation() {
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
    setFlash(`Объявление «${ad.title}» ${action === "approve" ? "одобрено и опубликовано" : "отклонено"}.`);
    q.refetch();
  };

  const card = (ad: PendingAdvertisement) => {
    const photos = [
      { label: "Объявление", url: ad.imageUrl },
      { label: "Снимок с места", url: ad.captureImage?.url },
    ].filter((p): p is { label: string; url: string } => !!p.url);
    const { user: author, captureMetadata: gps, autoModeration: auto } = ad;
    const mine = !!me && author?._id === me._id;

    return (
      <Card style={{ gap: 12 }}>
        <View style={parts.row}>
          <Badge tone="brand" text={ad.category ? categoryLabel(ad.category) : "Без категории"} />
          <Badge text={AD_TYPE_LABEL[ad.type]} />
          <T v="caption">
            {formatDate(ad.createdAt)} · {pluralize(ad.durationDays, ["день", "дня", "дней"])}
          </T>
        </View>
        {photos.length > 0 && (
          <View style={parts.actions}>
            {photos.map((p) => (
              <Pressable key={p.label} accessibilityRole="imagebutton" accessibilityLabel={`Увеличить: ${p.label}`} onPress={() => setPhoto(p.url)} style={{ flex: 1, gap: 4 }}>
                <Image source={{ uri: p.url }} style={styles.photo} contentFit="contain" recyclingKey={p.url} />
                <T v="caption">{p.label}</T>
              </Pressable>
            ))}
          </View>
        )}
        <T v="title">{ad.title}</T>
        <T style={{ color: colors.ink700 }}>{ad.description || "Без описания"}</T>
        <View style={{ gap: 6 }}>
          <Info label="Автор">
            {author ? lines(`${author.name} @${author.username}`, author.email, `Репутация ${author.reputationScore ?? 0}${author.isBlocked ? " · доступ заблокирован" : ""}`) : "—"}
          </Info>
          <Info label="Место">{[ad.location?.name, ad.location?.address].filter(Boolean).join(", ") || "—"}</Info>
          {gps && (
            <Info label="GPS">
              {lines(`±${Math.round(gps.accuracy)} м${gps.distanceMeters === undefined ? "" : ` · ${Math.round(gps.distanceMeters)} м до точки`}`, formatDateTime(gps.capturedAt))}
            </Info>
          )}
          {auto && (
            <Info label="Автопроверка">
              {lines(VERDICT[auto.verdict], !!auto.matchedTerms?.length && `Совпадения: ${auto.matchedTerms.join(", ")}`, !!auto.reasons?.length && `Причины: ${auto.reasons.join(", ")}`) || "—"}
            </Info>
          )}
        </View>
        {mine && <T v="caption">Это ваше объявление: одобрить его должен другой администратор.</T>}
        <View style={parts.actions}>
          <Button title="Одобрить" disabled={mine} style={parts.grow} onPress={() => open(ad, "approve")} />
          <Button title="Отклонить" variant="danger" style={parts.grow} onPress={() => open(ad, "reject")} />
        </View>
        <Button title="Открыть объявление" icon="eye-outline" variant="ghost" onPress={() => router.push({ pathname: "/ads/[id]", params: { id: ad._id } })} />
      </Card>
    );
  };

  const rejecting = target?.action === "reject";
  return (
    <>
      <AdminList query={q} renderItem={card} flash={flash} empty={{ icon: "checkmark-done-outline", title: "Очередь пуста", text: "Новых объявлений на модерации нет." }} />
      {target && (
        <ConfirmSheet
          title={rejecting ? "Отклонить объявление?" : "Одобрить объявление?"}
          text={rejecting ? `«${target.ad.title}» не будет опубликовано.` : `«${target.ad.title}» сразу станет видно всем пользователям.`}
          confirmTitle={rejecting ? "Отклонить" : "Одобрить и опубликовать"}
          danger={rejecting}
          disabled={rejecting && reason.trim().length < REASON_MIN}
          onConfirm={confirm}
          onError={q.refetch}
          onClose={() => setTarget(null)}
        >
          {rejecting && (
            <>
              <Field label="Причина отклонения" value={reason} onChangeText={setReason} maxLength={REASON_MAX} multiline style={parts.area} placeholder="Например: нарушает правила площадки" />
              <T v="caption">
                От {REASON_MIN} символов, {reason.trim().length}/{REASON_MAX}. Автор увидит причину.
              </T>
            </>
          )}
        </ConfirmSheet>
      )}
      <Modal visible={!!photo} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setPhoto(null)}>
        <View style={styles.viewer}>
          {photo && <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="contain" />}
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" hitSlop={10} onPress={() => setPhoto(null)} style={[styles.close, { top: insets.top + 8 }]}>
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

const styles = StyleSheet.create({
  photo: { width: "100%", aspectRatio: 3 / 4, borderRadius: radius.md, backgroundColor: colors.ink50 },
  viewer: { flex: 1, backgroundColor: "#000" },
  close: { position: "absolute", right: 12, width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
});
