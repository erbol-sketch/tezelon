import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { getCategories, startPublication, uploadContent } from "@/api/services";
import { FormMessage, FormScreen } from "@/components/Form";
import { Button, EmptyState, ErrorState, Field, Loading, T } from "@/components/ui";
import { type AdDraft, usePublish } from "@/features/publish/PublishContext";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@/hooks/useQuery";
import { errorMessage } from "@/lib/errors";
import { toUploadJpeg } from "@/lib/image";
import { AD_TYPE_LABEL } from "@/lib/format";
import { colors, fonts, radius } from "@/theme";
import type { AdType } from "@/types/domain";

const TYPES: { type: AdType; icon: "document-text-outline" | "image-outline" | "color-palette-outline"; hint: string }[] = [
  { type: "virtual_paper", icon: "document-text-outline", hint: "Текст на листовке" },
  { type: "photo", icon: "image-outline", hint: "Ваше изображение" },
  { type: "graffiti", icon: "color-palette-outline", hint: "Рисунок на стене" },
];
const NEEDS_IMAGE: AdType[] = ["photo", "graffiti"];
const DURATIONS = [7, 14, 30];

/** Шаг 1: данные объявления. Сессия публикации открывается здесь — изображение объявления загружается в неё. */
export default function PublishDetailsScreen() {
  const { status } = useAuth();
  const { draft, setDraft, session, setSession } = usePublish();
  const categories = useQuery("categories", () => getCategories());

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
    return <EmptyState icon="person-outline" title="Войдите в аккаунт" text="Размещать объявления могут только зарегистрированные пользователи." action={{ title: "Войти", onPress: () => router.push("/login") }} />;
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
      setError("Не удалось открыть изображение. Выберите другое.");
    }
  };

  const next = async () => {
    if (title.trim().length < 3) return setError("Название — минимум 3 символа.");
    if (!categoryId) return setError("Выберите категорию.");
    if (NEEDS_IMAGE.includes(type) && !image) return setError("Для этого формата добавьте изображение.");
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
        categoryName: cat?.name ?? "",
        type,
        durationDays,
        contentUri: NEEDS_IMAGE.includes(type) ? contentUri : undefined,
      };
      setDraft(d);
      router.push("/publish/ar");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen>
      <T v="caption">Шаг 1 из 2 · затем разместите объявление на стене через камеру</T>
      <Field label="Название" value={title} onChangeText={setTitle} maxLength={120} placeholder="Например: Ремонт телефонов" />
      <Field label="Описание (необязательно)" value={description} onChangeText={setDescription} maxLength={2000} multiline style={{ minHeight: 90, textAlignVertical: "top", paddingTop: 12 }} />

      <T v="label">Категория</T>
      <View style={styles.wrap}>
        {(categories.data ?? []).map((c) => (
          <Pressable key={c._id} onPress={() => setCategoryId(c._id)} style={[styles.chip, categoryId === c._id && styles.chipOn]}>
            <T style={[styles.chipText, categoryId === c._id && { color: "#fff" }]}>{c.name}</T>
          </Pressable>
        ))}
      </View>

      <T v="label">Формат</T>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {TYPES.map((t) => (
          <Pressable key={t.type} onPress={() => setType(t.type)} style={[styles.type, type === t.type && styles.typeOn]}>
            <Ionicons name={t.icon} size={22} color={type === t.type ? colors.brand600 : colors.ink500} />
            <T style={styles.typeTitle}>{AD_TYPE_LABEL[t.type]}</T>
            <T v="caption" style={{ fontSize: 11, textAlign: "center" }}>
              {t.hint}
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
              <Ionicons name="add-circle-outline" size={28} color={colors.brand600} />
              <T v="label">Добавить изображение (до 5 МБ)</T>
            </>
          )}
        </Pressable>
      )}

      <T v="label">Срок размещения</T>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {DURATIONS.map((d) => (
          <Pressable key={d} onPress={() => setDuration(d)} style={[styles.chip, { flex: 1, alignItems: "center" }, durationDays === d && styles.chipOn]}>
            <T style={[styles.chipText, durationDays === d && { color: "#fff" }]}>{d} дней</T>
          </Pressable>
        ))}
      </View>

      <FormMessage text={error} />
      <Button title="Далее: разместить на стене" icon="scan-outline" loading={busy} onPress={next} />
      <T v="caption" style={{ textAlign: "center" }}>
        Все объявления проходят ручную модерацию.
      </T>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 14, height: 38, borderRadius: radius.full, borderWidth: 1, borderColor: colors.ink100, backgroundColor: colors.surface, justifyContent: "center" },
  chipOn: { backgroundColor: colors.brand600, borderColor: colors.brand600 },
  chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink700 },
  type: { flex: 1, alignItems: "center", gap: 4, padding: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.ink100, backgroundColor: colors.surface },
  typeOn: { borderColor: colors.brand600, backgroundColor: colors.brand50 },
  typeTitle: { fontFamily: fonts.semibold, fontSize: 14 },
  picker: { height: 180, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.brand100, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", gap: 6, overflow: "hidden" },
});
