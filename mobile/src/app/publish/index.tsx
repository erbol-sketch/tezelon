import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { getCategories, startPublication, uploadContent } from "@/api/services";
import { FormMessage, FormScreen } from "@/components/Form";
import { Button, EmptyState, ErrorState, Field, Loading, T } from "@/components/ui";
import { BalancePill, InsufficientFundsCard } from "@/components/wallet";
import { type AdDraft, usePublish } from "@/features/publish/PublishContext";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@/hooks/useQuery";
import { useWallet } from "@/hooks/useWallet";
import { categoryName, errorMessage, type MessageKey, useI18n } from "@/i18n";
import { toUploadJpeg } from "@/lib/image";
import { fonts, radius, themed, useTheme } from "@/theme";
import type { AdType } from "@/types/domain";

const TYPES: { type: AdType; icon: "document-text-outline" | "image-outline"; hint: MessageKey }[] = [
  { type: "virtual_paper", icon: "document-text-outline", hint: "adType.virtual_paperHint" },
  { type: "photo", icon: "image-outline", hint: "adType.photoHint" },
];
const NEEDS_IMAGE: AdType[] = ["photo"];
const DURATIONS = [7, 14, 30];

/** Шаг 1: данные объявления. Сессия публикации открывается здесь — изображение объявления загружается в неё. */
export default function PublishDetailsScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const { status } = useAuth();
  const { draft, setDraft, session, setSession } = usePublish();
  const categories = useQuery("categories", () => getCategories());
  // Баланс обновляется при возвращении с экрана пополнения; поля формы — состояние этого экрана и не сбрасываются
  const wallet = useWallet();
  const [needFunds, setNeedFunds] = useState(false);

  const [title, setTitle] = useState(draft?.title ?? "");
  const [description, setDescription] = useState(draft?.description ?? "");
  const [categoryId, setCategoryId] = useState(draft?.categoryId ?? "");
  const [type, setType] = useState<AdType>(draft?.type ?? "virtual_paper");
  const [durationDays, setDuration] = useState(draft?.durationDays ?? 14);
  const [image, setImage] = useState<{ uri: string; mime: string } | null>(draft?.contentUri ? { uri: draft.contentUri, mime: "image/jpeg" } : null);
  const [uploadedUri, setUploadedUri] = useState<string | undefined>(draft?.contentUri);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === "loading") return <Loading />;
  if (status !== "authenticated")
    return <EmptyState icon="person-outline" title={t("auth.signInTitle")} text={t("publish.onlyUsers")} action={{ title: t("auth.signIn"), onPress: () => router.push("/login") }} />;
  if (categories.loading) return <Loading />;
  if (categories.error) return <ErrorState error={categories.error} onRetry={categories.refetch} />;

  const pickImage = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85, allowsEditing: false });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    try {
      // JPEG до 2048 px: backend принимает до 5 МБ и сверяет формат файла
      setImage({ uri: await toUploadJpeg(a.uri, 2048, a.width, a.height), mime: "image/jpeg" });
      setError(null);
    } catch {
      setError(t("publish.badImage"));
    }
  };

  // Нехватка средств: подсказка, пока баланс меньше цены (окончательно проверяет и списывает backend)
  const w = wallet.data;
  const short = !!w && w.chargeEnabled && w.balance < w.publicationPrice;
  const funds = needFunds && short && w ? { balance: w.balance, price: w.publicationPrice, missing: w.publicationPrice - w.balance } : null;

  const next = async () => {
    if (title.trim().length < 3) return setError(t("publish.shortTitle"));
    if (!categoryId) return setError(t("publish.needCategory"));
    if (NEEDS_IMAGE.includes(type) && !image) return setError(t("publish.needImage"));
    if (short) {
      setError(null);
      return setNeedFunds(true);
    }
    setBusy(true);
    setError(null);
    try {
      const s = session ?? (await startPublication());
      if (!session) setSession(s);
      let contentUri = uploadedUri;
      if (NEEDS_IMAGE.includes(type) && image && image.uri !== uploadedUri) {
        await uploadContent(s._id, image.uri, image.mime);
        contentUri = image.uri;
        setUploadedUri(image.uri);
      }
      const cat = categories.data?.find((c) => c._id === categoryId);
      const d: AdDraft = {
        title: title.trim(),
        description: description.trim(),
        categoryId,
        categoryName: categoryName(t, cat),
        type,
        durationDays,
        contentUri: NEEDS_IMAGE.includes(type) ? contentUri : undefined,
      };
      setDraft(d);
      router.push("/publish/ar");
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <T v="caption">{t("publish.step1of2")}</T>
        <BalancePill balance={wallet.data?.balance} />
      </View>
      <Field label={t("publish.name")} value={title} onChangeText={setTitle} maxLength={120} placeholder={t("publish.nameExample")} />
      <Field label={t("publish.descriptionOptional")} value={description} onChangeText={setDescription} maxLength={2000} multiline style={{ minHeight: 90, textAlignVertical: "top", paddingTop: 12 }} />

      <T v="label">{t("category.one")}</T>
      <View style={styles.wrap}>
        {(categories.data ?? []).map((c) => (
          <Pressable key={c._id} onPress={() => setCategoryId(c._id)} style={[styles.chip, categoryId === c._id && styles.chipOn]}>
            <T style={[styles.chipText, categoryId === c._id && { color: "#fff" }]}>{categoryName(t, c)}</T>
          </Pressable>
        ))}
      </View>

      <T v="label">{t("ad.format")}</T>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {TYPES.map((f) => (
          <Pressable key={f.type} onPress={() => setType(f.type)} style={[styles.type, type === f.type && styles.typeOn]}>
            <Ionicons name={f.icon} size={22} color={type === f.type ? colors.brandFg : colors.ink500} />
            <T style={styles.typeTitle}>{t(`adType.${f.type}`)}</T>
            <T v="caption" style={{ fontSize: 11, textAlign: "center" }}>
              {t(f.hint)}
            </T>
          </Pressable>
        ))}
      </View>

      {NEEDS_IMAGE.includes(type) && (
        <Pressable onPress={pickImage} style={styles.picker}>
          {image ? (
            <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
          ) : (
            <>
              <Ionicons name="add-circle-outline" size={28} color={colors.brandFg} />
              <T v="label">{t("publish.addImage")}</T>
            </>
          )}
        </Pressable>
      )}

      <T v="label">{t("publish.term")}</T>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {DURATIONS.map((d) => (
          <Pressable key={d} onPress={() => setDuration(d)} style={[styles.chip, { flex: 1, alignItems: "center" }, durationDays === d && styles.chipOn]}>
            <T style={[styles.chipText, durationDays === d && { color: "#fff" }]}>{t("common.days", { n: d })}</T>
          </Pressable>
        ))}
      </View>

      <FormMessage text={error} />
      {funds ? <InsufficientFundsCard info={funds} /> : null}
      <Button title={t("publish.nextWall")} icon="scan-outline" loading={busy} onPress={next} />
      <T v="caption" style={{ textAlign: "center" }}>
        {t("publish.moderationNote")}
      </T>
    </FormScreen>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: { paddingHorizontal: 14, height: 38, borderRadius: radius.full, borderWidth: 1, borderColor: colors.ink100, backgroundColor: colors.surface, justifyContent: "center" },
    chipOn: { backgroundColor: colors.brand600, borderColor: colors.brand600 },
    chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink700 },
    type: { flex: 1, alignItems: "center", gap: 4, padding: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.ink100, backgroundColor: colors.surface },
    typeOn: { borderColor: colors.brand600, backgroundColor: colors.brand50 },
    typeTitle: { fontFamily: fonts.semibold, fontSize: 14 },
    picker: { height: 180, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.brand100, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", gap: 6, overflow: "hidden" },
  }),
);
