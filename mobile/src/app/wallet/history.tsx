import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { listMyTransactions } from "@/api/wallet";
import { AdminList, Chips } from "@/components/admin/parts";
import { Card, EmptyState } from "@/components/ui";
import { TxRow } from "@/components/wallet";
import { useAuth } from "@/hooks/useAuth";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { TX_STATUS_LABEL, TX_TYPE_LABEL, useI18n } from "@/i18n";
import { TX_STATUSES, TX_TYPES, type TxStatus, type TxType } from "@/i18n/shared/wallet";

/** История операций: фильтры по типу и статусу, постраничная загрузка. */
export default function WalletHistoryScreen() {
  const { t } = useI18n();
  const { status } = useAuth();
  if (status !== "authenticated") return <EmptyState icon="person-outline" title={t("auth.signInTitle")} action={{ title: t("auth.signIn"), onPress: () => router.push("/login") }} />;
  return <History />;
}

function History() {
  const { t } = useI18n();
  const [type, setType] = useState<TxType | "">("");
  const [state, setState] = useState<TxStatus | "">("");
  const q = usePagedQuery(`wallet:history:${type}:${state}`, (page, signal) => listMyTransactions(page, { type: type || undefined, status: state || undefined }, signal));

  return (
    <AdminList
      query={q}
      flash={null}
      header={
        <View style={{ gap: 10 }}>
          <Chips value={type} options={[{ value: "" as const, label: t("common.all") }, ...TX_TYPES.map((v) => ({ value: v, label: t(TX_TYPE_LABEL[v]) }))]} onChange={setType} />
          <Chips value={state} options={[{ value: "" as const, label: t("common.all") }, ...TX_STATUSES.map((v) => ({ value: v, label: t(TX_STATUS_LABEL[v]) }))]} onChange={setState} />
        </View>
      }
      renderItem={(tx) => (
        <Card style={{ paddingVertical: 0 }}>
          <TxRow tx={tx} onPress={() => router.push({ pathname: "/wallet/tx/[id]", params: { id: tx._id } })} />
        </Card>
      )}
      empty={{ icon: "receipt-outline", title: t("tx.empty"), text: t("tx.emptyText") }}
    />
  );
}
