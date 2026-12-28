import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { adjustBalance, getUserWallet, newIdempotencyKey } from "@/api/wallet";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { Badge, Info, parts } from "@/components/admin/parts";
import { AdminTxList } from "@/components/admin/TxList";
import { FormMessage } from "@/components/Form";
import { Button, Card, ErrorState, Field, Loading, T } from "@/components/ui";
import { useMoney } from "@/components/wallet";
import { useQuery } from "@/hooks/useQuery";
import { useI18n } from "@/i18n";
import { groupDigits, parseSignedAmount } from "@/i18n/shared/wallet";
import { fonts, themed } from "@/theme";

/** Пользователь в админ-панели: кошелёк, корректировка баланса и вкладка «Транзакции». */
function UserWallet({ id }: { id: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const styles = useStyles();
  const money = useMoney();
  const q = useQuery(`admin:user:wallet:${id}`, (signal) => getUserWallet(id, signal));
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  // Один ключ на одну корректировку: повторная отправка той же формы не применится дважды
  const [key, setKey] = useState(newIdempotencyKey);
  const [txVersion, setTxVersion] = useState(0);

  if (q.error && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!q.data) return <Loading />;
  const { user, wallet } = q.data;

  const review = () => {
    const amount = parseSignedAmount(amountText);
    if (amount === null || amount === 0) return setError(t("adjust.badAmount"));
    if (reason.trim().length < 5) return setError(t("adjust.badReason"));
    setError(null);
    setFlash(null);
    setConfirming(amount);
  };

  const apply = async () => {
    if (confirming === null) return;
    await adjustBalance(id, { amount: confirming, reason: reason.trim(), idempotencyKey: key });
    setConfirming(null);
    setAmountText("");
    setReason("");
    setKey(newIdempotencyKey());
    setFlash(t("adjust.done"));
    q.refetch();
    setTxVersion((v) => v + 1);
  };

  const header = (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 8 }}>
        <T v="title">{user.name || user.username}</T>
        <View style={parts.row}>
          <T v="caption">@{user.username}</T>
          {user.role === "admin" && <Badge text={t("profile.roleAdmin")} tone="brand" />}
          {user.isBlocked && <Badge text={t("users.blocked")} tone="danger" />}
        </View>
        <Info label="Email">{user.email}</Info>
        {user.createdAt ? <Info label={t("users.registered")}>{i18n.date(user.createdAt)}</Info> : null}
        <T v="caption">{t("wallet.balance")}</T>
        <T style={styles.balance} selectable>
          {money(wallet.balance)}
        </T>
      </Card>
      <Card style={{ gap: 10 }}>
        <T v="title">{t("adjust.title")}</T>
        <Field label={t("adjust.amount")} value={amountText} onChangeText={(v) => setAmountText(v.replace(/[^\d\s+\-−]/g, ""))} keyboardType="numbers-and-punctuation" maxLength={14} />
        <Field label={t("adjust.reason")} value={reason} onChangeText={setReason} maxLength={300} multiline style={parts.area} />
        <FormMessage text={error} />
        <FormMessage text={flash} tone="success" />
        <Button title={t("adjust.apply")} variant="secondary" onPress={review} />
      </Card>
      <T v="h2">{t("admin.transactions")}</T>
    </View>
  );

  return (
    <>
      <AdminTxList key={txVersion} userId={id} header={header} onChanged={q.refetch} />
      {confirming !== null && (
        <ConfirmSheet
          title={t("adjust.confirmTitle")}
          text={t("adjust.confirmText", { user: `@${user.username}`, amount: `${confirming > 0 ? "+" : ""}${groupDigits(confirming)}` })}
          confirmTitle={t("adjust.apply")}
          danger={confirming < 0}
          onConfirm={apply}
          onClose={() => setConfirming(null)}
        />
      )}
    </>
  );
}

export default function AdminUserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AdminGuard>{id ? <UserWallet id={String(id)} /> : <Loading />}</AdminGuard>;
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    balance: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 32, color: colors.ink900 },
  }),
);
