import { router } from "expo-router";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listMyTransactions } from "@/api/wallet";
import { FormMessage } from "@/components/Form";
import { Button, Card, EmptyState, ErrorState, Loading, MenuRow, T } from "@/components/ui";
import { openTopUp, TxRow, useMoney } from "@/components/wallet";
import { useAuth } from "@/hooks/useAuth";
import { useRefetchOnReturn } from "@/hooks/usePagedQuery";
import { useQuery } from "@/hooks/useQuery";
import { useWallet } from "@/hooks/useWallet";
import { errorMessage, useI18n } from "@/i18n";
import { fonts, themed, useTheme } from "@/theme";

/** «Мой кошелёк»: баланс, пополнение, стоимость размещения и последние операции. */
export default function WalletScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const money = useMoney();
  const { status } = useAuth();
  const wallet = useWallet();
  const recent = useQuery(status === "authenticated" ? "wallet:recent" : null, (signal) => listMyTransactions(1, {}, signal, 5));
  useRefetchOnReturn(recent.refetch);

  if (status !== "authenticated") return <EmptyState icon="person-outline" title={t("auth.signInTitle")} action={{ title: t("auth.signIn"), onPress: () => router.push("/login") }} />;
  if (wallet.error && !wallet.data) return <ErrorState error={wallet.error} onRetry={wallet.refetch} />;
  if (!wallet.data) return <Loading />;
  const w = wallet.data;

  const refresh = () => {
    wallet.refetch();
    recent.refetch();
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}
      refreshControl={<RefreshControl refreshing={wallet.refreshing} onRefresh={refresh} tintColor={colors.brandFg} colors={[colors.brandFg]} progressBackgroundColor={colors.surface} />}
    >
      <Card style={{ gap: 12 }}>
        <T v="caption">{t("wallet.balance")}</T>
        <T style={styles.balance} selectable>
          {money(w.balance)}
        </T>
        <T v="caption">{w.chargeEnabled ? t("wallet.price", { amount: money(w.publicationPrice) }) : t("wallet.priceOff")}</T>
        <Button title={t("wallet.topUp")} icon="add-circle-outline" onPress={openTopUp} />
      </Card>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <MenuRow icon="receipt-outline" title={t("wallet.history")} hint={t("wallet.historyHint")} onPress={() => router.push("/wallet/history")} />
      </Card>

      <View style={{ gap: 4 }}>
        <T v="label">{t("wallet.recent")}</T>
        {recent.error ? <FormMessage text={errorMessage(recent.error, t)} /> : null}
        {!recent.data ? (
          recent.error ? null : <Loading />
        ) : recent.data.items.length === 0 ? (
          <EmptyState icon="receipt-outline" title={t("tx.empty")} text={t("tx.emptyText")} />
        ) : (
          <Card style={{ paddingVertical: 4 }}>
            {recent.data.items.map((tx, i) => (
              <View key={tx._id}>
                {i > 0 && <View style={styles.sep} />}
                <TxRow tx={tx} onPress={() => router.push({ pathname: "/wallet/tx/[id]", params: { id: tx._id } })} />
              </View>
            ))}
          </Card>
        )}
      </View>
    </ScrollView>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    balance: { fontFamily: fonts.extrabold, fontSize: 32, lineHeight: 38, color: colors.ink900 },
    sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.ink100 },
  }),
);
