import { router } from "expo-router";
import { View } from "react-native";
import { Button, EmptyState } from "@/components/ui";
import { usePublish } from "@/features/publish/PublishContext";

/** Шаг 3: объявление создано и ждёт ручной модерации. */
export default function PublishDoneScreen() {
  const { created } = usePublish();
  const pending = !created || created.status === "pending";

  return (
    <View style={{ flex: 1, padding: 16 }}>
      <EmptyState
        icon="checkmark-circle-outline"
        title={pending ? "Отправлено на модерацию" : "Объявление опубликовано"}
        text={pending ? "Мы проверим объявление и пришлём уведомление о результате. Статус — в разделе «Мои объявления»." : undefined}
      />
      <View style={{ gap: 10 }}>
        <Button
          title="Мои объявления"
          onPress={() => {
            router.dismissAll();
            router.push("/my-ads");
          }}
        />
        <Button title="На главную" variant="secondary" onPress={() => router.dismissAll()} />
      </View>
    </View>
  );
}
