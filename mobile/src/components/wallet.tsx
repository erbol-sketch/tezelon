import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { WalletTx } from "@/api/wallet";
import { Badge, Info } from "@/components/admin/parts";
import { Button, Card, T } from "@/components/ui";
import { TX_STATUS_LABEL, TX_TYPE_LABEL, useI18n } from "@/i18n";
import { compactAmount, groupDigits, type InsufficientFunds, txSign, txTone } from "@/i18n/shared/wallet";
import { fonts, radius, themed, useTheme } from "@/theme";

/** «1 250 сум» на языке интерфейса. */
export function useMoney() {
  const { t } = useI18n();
  return useCallback((n: number) => t("wallet.uzs", { amount: groupDigits(n) }), [t]);
}

let lastOpen = 0;
/**
 * Единственный путь на экран пополнения. Двойное нажатие не открывает второй экран;
 * сам экран пополнения этот переход не вызывает, поэтому дубликатов в стеке нет.
 */
export function openTopUp() {
  const now = Date.now();
  if (now - lastOpen < 1000) return;
  lastOpen = now;
  router.push("/wallet/top-up");
}

/** Овальный бейдж баланса: иконка кошелька, краткая сумма и круглая зелёная «+». */
export function BalancePill({ balance, onOpen }: { balance: number | undefined; onOpen?: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const money = useMoney();
  const label = balance === undefined ? "…" : compactAmount(balance);
  return (
    <View style={styles.pill}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={balance === undefined ? t("wallet.balance") : t("wallet.pillA11y", { amount: money(balance) })}
        onPress={onOpen ?? (() => router.push("/wallet"))}
        hitSlop={6}
        style={styles.pillBody}
      >
        <Ionicons name="wallet-outline" size={17} color={colors.brandFg} />
        <T style={styles.pillText} numberOfLines={1}>
          {label}
        </T>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t("wallet.topUpA11y")} onPress={openTopUp} hitSlop={8} style={styles.plus}>
        <Ionicons name="add" size={18} color="#fff" />
      </Pressable>
    </View>
  );
}

/** Строка истории: тип, описание, дата, ID, статус и сумма со знаком и цветом. */
export function TxRow({ tx, onPress, showUser }: { tx: WalletTx; onPress?: () => void; showUser?: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { colors } = useTheme();
  const styles = useStyles();
  const money = useMoney();
  const tone = txTone(tx);
  const color = { credit: colors.brandFg, debit: colors.ink900, refund: colors.warning600, failed: colors.ink500 }[tone];
  const icon = ({ topup: "arrow-down-circle-outline", charge: "megaphone-outline", refund: "return-down-back-outline", adjustment: "construct-outline" } as const)[tx.type];
  const user = showUser && typeof tx.user === "object" ? tx.user : null;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={!onPress} style={styles.row}>
      <View style={[styles.icon, { backgroundColor: tone === "failed" ? colors.ink100 : tone === "refund" ? colors.warning50 : colors.brand50 }]}>
        <Ionicons name={icon} size={20} color={tone === "failed" ? colors.ink500 : tone === "refund" ? colors.warning600 : colors.brandFg} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="title" numberOfLines={1}>
          {t(TX_TYPE_LABEL[tx.type])}
        </T>
        {tx.advertisement?.title || tx.description ? (
          <T v="caption" numberOfLines={1}>
            {tx.advertisement?.title ?? tx.description}
          </T>
        ) : null}
        {user ? (
          <T v="caption" numberOfLines={1}>
            @{user.username}
          </T>
        ) : null}
        <T v="caption" numberOfLines={1}>
          {i18n.dateTime(tx.createdAt)} · {tx.code}
        </T>
        <View style={{ flexDirection: "row", gap: 6, marginTop: 2 }}>
          <Badge text={t(TX_STATUS_LABEL[tx.status])} tone={tx.status === "completed" ? "brand" : "danger"} />
          {tx.isTest ? <Badge text={t("tx.test")} tone="warning" /> : null}
        </View>
      </View>
      <T style={[styles.amount, { color }, tx.status !== "completed" && styles.struck]}>
        {txSign(tx)}
        {money(tx.amount)}
      </T>
    </Pressable>
  );
}

/** Все поля операции; ID можно выделить и скопировать. */
export function TxDetailsCard({ tx }: { tx: WalletTx }) {
  const i18n = useI18n();
  const { t } = i18n;
  const money = useMoney();
  const admin = typeof tx.createdBy === "object" && tx.createdBy ? tx.createdBy : null;
  return (
    <Card style={{ gap: 8 }}>
      <TxRow tx={tx} />
      <Info label={t("tx.id")}>{tx.code}</Info>
      <Info label={t("tx.typeLabel")}>{t(TX_TYPE_LABEL[tx.type])}</Info>
      <Info label={t("tx.statusLabel")}>{t(TX_STATUS_LABEL[tx.status])}</Info>
      <Info label={t("tx.amount")}>
        {txSign(tx)}
        {money(tx.amount)}
      </Info>
      <Info label={t("tx.date")}>{i18n.dateTime(tx.createdAt)}</Info>
      {tx.balanceAfter !== undefined ? <Info label={t("tx.balanceAfter")}>{money(tx.balanceAfter)}</Info> : null}
      {tx.advertisement ? <Info label={t("tx.ad")}>{tx.advertisement.title}</Info> : null}
      {tx.description ? <Info label={t("tx.description")}>{tx.description}</Info> : null}
      {admin ? <Info label={t("tx.admin")}>@{admin.username}</Info> : null}
    </Card>
  );
}

/** Нехватка средств при размещении: сколько не хватает и переход к пополнению. Форма остаётся на месте. */
export function InsufficientFundsCard({ info, onRetry, retrying }: { info: InsufficientFunds; onRetry?: () => void; retrying?: boolean }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const money = useMoney();
  return (
    <Card style={{ gap: 10, borderWidth: 1, borderColor: colors.warning600 }}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <Ionicons name="wallet-outline" size={22} color={colors.warning600} />
        <T v="title" style={{ flex: 1 }}>
          {t("wallet.insufficientTitle")}
        </T>
      </View>
      <T>{t("wallet.insufficientText", { price: money(info.price), balance: money(info.balance), missing: money(info.missing) })}</T>
      <T v="caption">{t("wallet.insufficientKeep")}</T>
      <Button title={t("wallet.topUpA11y")} icon="add-circle-outline" onPress={openTopUp} />
      {onRetry ? <Button title={t("wallet.publishNow")} variant="secondary" loading={retrying} onPress={onRetry} /> : null}
    </Card>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    pill: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, height: 36, paddingLeft: 12, paddingRight: 3, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.brand100 },
    pillBody: { flexDirection: "row", alignItems: "center", gap: 6, height: "100%" },
    pillText: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink900, maxWidth: 72 },
    plus: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.brand600, alignItems: "center", justifyContent: "center" },
    row: { flexDirection: "row", gap: 12, alignItems: "flex-start", paddingVertical: 12 },
    icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
    amount: { fontFamily: fonts.bold, fontSize: 15, textAlign: "right", maxWidth: 130 },
    struck: { textDecorationLine: "line-through" },
  }),
);
