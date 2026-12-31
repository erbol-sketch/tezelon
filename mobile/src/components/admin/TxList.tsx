import { router } from "expo-router";
import { type ReactElement, useEffect, useState } from "react";
import { View } from "react-native";
import { listAllTransactions, refundCharge, type WalletTx } from "@/api/wallet";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, Chips, parts } from "@/components/admin/parts";
import { Button, Card, Field } from "@/components/ui";
import { TxDetailsCard, TxRow, useMoney } from "@/components/wallet";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { TX_STATUS_LABEL, TX_TYPE_LABEL, useI18n } from "@/i18n";
import { TX_STATUSES, TX_TYPES, type TxStatus, type TxType } from "@/i18n/shared/wallet";

type AdminTx = WalletTx & { refundedBy?: string };

/**
 * Операции кошельков для администратора: поиск по ID, фильтры, подробности по нажатию,
 * переход к пользователю и ручной возврат оплаты отклонённого объявления (один раз).
 */
export function AdminTxList({ userId, header, onChanged }: { userId?: string; header?: ReactElement; onChanged?: () => void }) {
  const { t } = useI18n();
  const money = useMoney();
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState<TxType | "">("");
  const [state, setState] = useState<TxStatus | "">("");
  const [open, setOpen] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<AdminTx | null>(null);
  const [reason, setReason] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const q = usePagedQuery<AdminTx>(`admin:tx:${userId ?? ""}:${type}:${state}:${search}`, (page, signal) =>
    listAllTransactions(page, { userId, type: type || undefined, status: state || undefined, q: search || undefined }, signal),
  );

  useEffect(() => {
    const id = setTimeout(() => setSearch(/^[A-Za-z0-9-]*$/.test(text.trim()) ? text.trim() : ""), 400);
    return () => clearTimeout(id);
  }, [text]);

  const confirmRefund = async () => {
    if (!refunding) return;
    await refundCharge(refunding._id, reason.trim());
    setRefunding(null);
    setFlash(t("refund.done"));
    q.refetch();
    onChanged?.();
  };

  const card = (tx: AdminTx) => {
    const user = typeof tx.user === "object" ? tx.user : null;
    const canRefund = tx.type === "charge" && tx.status === "completed" && tx.advertisement?.status === "rejected" && !tx.refundedBy;
    return (
      <Card style={{ paddingVertical: 0, gap: 0 }}>
        {open === tx._id ? <TxDetailsCard tx={tx} /> : <TxRow tx={tx} showUser={!userId} onPress={() => setOpen(tx._id)} />}
        {open === tx._id && (
          <View style={[parts.actions, { paddingBottom: 12, flexWrap: "wrap" }]}>
            {!userId && user ? <Button title={t("tx.openUser")} variant="secondary" onPress={() => router.push({ pathname: "/admin/user/[id]", params: { id: user._id } })} /> : null}
            {canRefund ? (
              <Button
                title={t("refund.button", { amount: money(tx.amount) })}
                onPress={() => {
                  setReason("");
                  setFlash(null);
                  setRefunding(tx);
                }}
              />
            ) : null}
            {tx.refundedBy ? <Badge text={`${t("refund.refunded")}: ${tx.refundedBy}`} tone="warning" /> : null}
            <Button title={t("common.hide")} variant="ghost" onPress={() => setOpen(null)} />
          </View>
        )}
      </Card>
    );
  };

  return (
    <>
      <AdminList
        query={q}
        flash={flash}
        renderItem={card}
        header={
          <View style={{ gap: 10 }}>
            {header}
            <Field label={t("tx.search")} value={text} onChangeText={setText} maxLength={40} placeholder={t("tx.searchPlaceholder")} autoCapitalize="characters" autoCorrect={false} />
            <Chips value={type} options={[{ value: "" as const, label: t("common.all") }, ...TX_TYPES.map((v) => ({ value: v, label: t(TX_TYPE_LABEL[v]) }))]} onChange={setType} />
            <Chips value={state} options={[{ value: "" as const, label: t("common.all") }, ...TX_STATUSES.map((v) => ({ value: v, label: t(TX_STATUS_LABEL[v]) }))]} onChange={setState} />
          </View>
        }
        empty={{ icon: "receipt-outline", title: t("tx.empty") }}
      />
      {refunding && (
        <ConfirmSheet
          title={t("refund.title")}
          text={t("refund.text")}
          confirmTitle={t("refund.button", { amount: money(refunding.amount) })}
          disabled={reason.trim().length < 5}
          onConfirm={confirmRefund}
          onError={q.refetch}
          onClose={() => setRefunding(null)}
        >
          <Field label={t("refund.reason")} value={reason} onChangeText={setReason} maxLength={300} multiline style={parts.area} />
        </ConfirmSheet>
      )}
    </>
  );
}
