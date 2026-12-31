import { router } from "expo-router";
import { View } from "react-native";
import { Button, EmptyState } from "@/components/ui";
import { usePublish } from "@/features/publish/PublishContext";
import { useI18n } from "@/i18n";

/** Шаг 3: объявление создано и ждёт ручной модерации. */
export default function PublishDoneScreen() {
  const { t } = useI18n();
  const { created } = usePublish();
  const pending = !created || created.status === "pending";

  return (
    <View style={{ flex: 1, padding: 16 }}>
      <EmptyState
        icon="checkmark-circle-outline"
        title={pending ? t("publish.sentTitle") : t("publish.publishedTitle")}
        text={pending ? t("publish.sentText") : undefined}
      />
      <View style={{ gap: 10 }}>
        <Button
          title={t("profile.myAds")}
          onPress={() => {
            router.dismissAll();
            router.push("/my-ads");
          }}
        />
        <Button title={t("common.toHome")} variant="secondary" onPress={() => router.dismissAll()} />
      </View>
    </View>
  );
}
