import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { confirmTestTopUp, createTopUp, listProviders, type TopUpOrder } from "@/api/wallet";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { Badge, Chips } from "@/components/admin/parts";
import { FormMessage, FormScreen } from "@/components/Form";
import { Button, Card, EmptyState, ErrorState, Field, Loading, T } from "@/components/ui";
import { useMoney } from "@/components/wallet";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@/hooks/useQuery";
import { useWallet } from "@/hooks/useWallet";
import { errorMessage, TOPUP_STATUS_LABEL, useI18n } from "@/i18n";
import { groupDigits, parseAmount, QUICK_AMOUNTS } from "@/i18n/shared/wallet";
import { fonts, radius, themed, useTheme } from "@/theme";

/**
 * Пополнение баланса — один экран поверх того, откуда его открыли (публикация, профиль, кошелёк).
 * «Назад» и системная кнопка Android возвращают туда же, данные формы публикации не теряются.
 * Настоящие платёжные системы не подключены; тестовый способ доступен только вне production.
 */
export default function TopUpScreen() {
  const { t } = useI18n();
  const { status } = useAuth();
  if (status !== "authenticated") return <EmptyState icon="person-outline" title={t("auth.signInTitle")} action={{ title: t("auth.signIn"), onPress: () => router.push("/login") }} />;
  return <TopUp />;
}

function TopUp() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const money = useMoney();
  const wallet = useWallet();
  const providers = useQuery("wallet:providers", (signal) => listProviders(signal));
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<TopUpOrder | null>(null);
  const [testing, setTesting] = useState<TopUpOrder | null>(null);
  const running = useRef(false);

  if (wallet.error && !wallet.data) return <ErrorState error={wallet.error} onRetry={wallet.refetch} />;
  if (providers.error) return <ErrorState error={providers.error} onRetry={providers.refetch} />;
  if (!wallet.data || !providers.data) return <Loading />;

  const { min, max } = wallet.data.topUpLimits;
  const available = providers.data.filter((p) => p.available);
  const provider = picked ?? available[0]?.id ?? null;
  const amount = parseAmount(text);

  const submit = async () => {
    if (running.current) return;
    if (amount === null || amount < min || amount > max) return setError(t("topup.badAmount", { min: groupDigits(min), max: groupDigits(max) }));
    if (!provider) return setError(t("topup.chooseMethod"));
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await createTopUp(amount, provider);
      if (r.payment.action === "test_confirm") setTesting(r.order);
      else setOrder(r.order);
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const finishTest = async (outcome: "success" | "fail") => {
    if (!testing) return;
    const result = await confirmTestTopUp(testing._id, outcome);
    setTesting(null);
    setOrder(result);
    wallet.refetch();
  };

  if (order) {
    const paid = order.status === "paid";
    return (
      <FormScreen>
        <Card style={{ gap: 12, alignItems: "center" }}>
          <Ionicons name={paid ? "checkmark-circle" : order.status === "pending" ? "time-outline" : "close-circle"} size={56} color={paid ? colors.brandFg : order.status === "pending" ? colors.warning600 : colors.danger600} />
          <T v="h2" style={{ textAlign: "center" }}>
            {paid ? t("topup.success", { amount: money(order.amount) }) : t(TOPUP_STATUS_LABEL[order.status])}
          </T>
          {order.status === "failed" ? <T style={{ textAlign: "center" }}>{t("topup.failedText")}</T> : null}
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Badge text={t(TOPUP_STATUS_LABEL[order.status])} tone={paid ? "brand" : order.status === "pending" ? "warning" : "danger"} />
            {order.isTest ? <Badge text={t("tx.test")} tone="warning" /> : null}
          </View>
          <T v="caption" selectable>
            {t("topup.order", { code: order.code })}
          </T>
          <T v="caption">
            {t("topup.current")}: {money(wallet.data.balance)}
          </T>
        </Card>
        <Button title={t("topup.back")} onPress={() => router.back()} />
        <Button
          title={t("topup.again")}
          variant="secondary"
          onPress={() => {
            setOrder(null);
            setText("");
          }}
        />
      </FormScreen>
    );
  }

  return (
    <FormScreen>
      <Card style={{ gap: 4 }}>
        <T v="caption">{t("topup.current")}</T>
        <T style={styles.balance}>{money(wallet.data.balance)}</T>
      </Card>

      <Field
        label={t("topup.amount")}
        value={text}
        onChangeText={(v) => {
          setText(v.replace(/[^\d\s]/g, ""));
          setError(null);
        }}
        keyboardType="number-pad"
        maxLength={12}
        placeholder={groupDigits(QUICK_AMOUNTS[1])}
      />
      <T v="caption">{t("topup.range", { min: money(min), max: money(max) })}</T>

      <T v="label">{t("topup.quick")}</T>
      <Chips value={amount !== null ? String(amount) : ""} options={QUICK_AMOUNTS.map((a) => ({ value: String(a), label: groupDigits(a) }))} onChange={(v) => setText(v)} wrap />

      <T v="label">{t("topup.methods")}</T>
      <View style={{ gap: 8 }}>
        {providers.data.map((p) => {
          const active = p.id === provider;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: active, disabled: !p.available }}
              disabled={!p.available}
              onPress={() => setPicked(p.id)}
              style={[styles.method, active && styles.methodOn, !p.available && { opacity: 0.55 }]}
            >
              <Ionicons name={p.isTest ? "flask-outline" : "card-outline"} size={22} color={active ? colors.brandFg : colors.ink500} />
              <T v="title" style={{ flex: 1 }}>
                {p.isTest ? t("topup.testMethod") : p.title}
              </T>
              {p.isTest ? <Badge text={t("tx.test")} tone="warning" /> : !p.available ? <Badge text={t("topup.soon")} /> : null}
            </Pressable>
          );
        })}
      </View>
      {available.length === 0 ? <FormMessage text={t("topup.noMethods")} /> : null}
      {available.some((p) => p.isTest) ? <T v="caption">{t("topup.testNote")}</T> : null}

      <FormMessage text={error} />
      <Button title={t("topup.continue")} loading={busy} disabled={available.length === 0} onPress={submit} />

      {testing && (
        <ConfirmSheet
          title={t("topup.testTitle")}
          text={`${t("topup.testText", { amount: money(testing.amount) })}\n\n${t("topup.testNote")}`}
          confirmTitle={t("topup.testPay")}
          onConfirm={() => finishTest("success")}
          onClose={() => {
            setTesting(null);
            setOrder(testing);
          }}
        >
          <Button title={t("topup.testDecline")} variant="secondary" onPress={() => finishTest("fail").catch((e: unknown) => setError(errorMessage(e, t)))} />
        </ConfirmSheet>
      )}
    </FormScreen>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    balance: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 32, color: colors.ink900 },
    method: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.ink100, backgroundColor: colors.surface },
    methodOn: { borderColor: colors.brand600, backgroundColor: colors.brand50 },
  }),
);
