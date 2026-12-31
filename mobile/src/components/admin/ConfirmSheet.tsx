import { type ReactNode, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FormMessage } from "@/components/Form";
import { Button, T } from "@/components/ui";
import { type ErrorContext, errorMessage, useI18n } from "@/i18n";
import { radius, themed, useTheme } from "@/theme";

interface Props {
  title: string;
  text?: string;
  confirmTitle: string;
  danger?: boolean;
  disabled?: boolean;
  /** Тексты ошибок: по умолчанию — для действий администратора */
  errorContext?: ErrorContext;
  /** Закрытие окна после успеха — на стороне экрана. */
  onConfirm: () => Promise<void>;
  onError?: () => void;
  onClose: () => void;
  children?: ReactNode;
}

/**
 * Подтверждение действия администратора. Пока запрос выполняется, окно нельзя закрыть или отправить повторно;
 * при ошибке оно остаётся открытым с её текстом.
 */
export function ConfirmSheet({ title, text, confirmTitle, danger, disabled, errorContext = "admin", onConfirm, onError, onClose, children }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (e) {
      setError(errorMessage(e, t, errorContext));
      onError?.();
    }
    running.current = false;
    setBusy(false);
  };
  const close = () => {
    if (!running.current) onClose();
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable accessibilityLabel={t("common.close")} onPress={close} style={StyleSheet.absoluteFill} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
            <T v="h2">{title}</T>
            {text ? <T style={{ color: colors.ink700 }}>{text}</T> : null}
            {children}
            <FormMessage text={error} />
          </ScrollView>
          <View style={{ gap: 8 }}>
            <Button title={confirmTitle} variant={danger ? "danger" : "primary"} loading={busy} disabled={disabled} onPress={confirm} />
            <Button title={t("common.cancel")} variant="ghost" disabled={busy} onPress={close} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
    sheet: { maxHeight: "88%", gap: 14, backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 20, paddingHorizontal: 16 },
  }),
);
