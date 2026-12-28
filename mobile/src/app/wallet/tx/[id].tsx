import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMyTransaction } from "@/api/wallet";
import { Card, ErrorState, Loading, T } from "@/components/ui";
import { TxDetailsCard, TxRow } from "@/components/wallet";
import { useQuery } from "@/hooks/useQuery";
import { useI18n } from "@/i18n";

/** Операция пользователя и связанные с ней (например, возврат к списанию). Чужая операция — 404 от backend. */
export default function WalletTxScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(id ? `wallet:tx:${id}` : null, (signal) => getMyTransaction(String(id), signal));

  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!q.data) return <Loading />;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}>
      <TxDetailsCard tx={q.data} />
      {q.data.related.length > 0 && (
        <View style={{ gap: 8 }}>
          <T v="label">{t("tx.related")}</T>
          {q.data.related.map((r) => (
            <Card key={r._id} style={{ paddingVertical: 0 }}>
              <TxRow tx={r} onPress={() => router.push({ pathname: "/wallet/tx/[id]", params: { id: r._id } })} />
            </Card>
          ))}
        </View>
      )}
    </ScrollView>
  );
}
