import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { createReport } from "@/api/services";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { parts } from "@/components/admin/parts";
import { Field, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { REPORT_COMMENT_MAX, REPORT_REASONS, type ReportReason, reportPayload, validateReport } from "@/i18n/shared/report";
import { fonts, radius, themed, useTheme } from "@/theme";

/**
 * Форма жалобы на объявление: причина (обязательно) и комментарий (обязателен только для «Другое»).
 * Пока запрос выполняется, окно нельзя закрыть или отправить повторно (ConfirmSheet); при ошибке оно остаётся открытым.
 */
export function ReportSheet({ advertisementId, onSent, onClose }: { advertisementId: string; onSent: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState("");
  const problem = validateReport({ reason, comment });
  // Пока причина не выбрана, кнопка просто недоступна; подсказку показываем, когда есть что исправить
  const hint = reason && problem ? t(problem) : undefined;

  return (
    <ConfirmSheet
      title={t("reportForm.title")}
      text={t("reportForm.intro")}
      confirmTitle={t("reportForm.send")}
      danger
      disabled={!!problem}
      errorContext="default"
      onConfirm={async () => {
        if (validateReport({ reason, comment })) return;
        await createReport(reportPayload(advertisementId, { reason, comment }));
        onSent();
      }}
      onClose={onClose}
    >
      <View accessibilityRole="radiogroup" accessibilityLabel={t("reportForm.reason")} style={{ gap: 6 }}>
        <T v="label">{t("reportForm.reason")}</T>
        {REPORT_REASONS.map((r) => {
          const on = reason === r;
          return (
            <Pressable
              key={r}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => setReason(r)}
              style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && { opacity: 0.8 }]}
            >
              <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={20} color={on ? colors.brandFg : colors.ink300} />
              <T style={[{ flex: 1 }, on && { fontFamily: fonts.semibold }]}>{t(`report.reason.${r}`)}</T>
            </Pressable>
          );
        })}
      </View>
      <Field
        label={t(reason === "other" ? "reportForm.commentRequired" : "reportForm.commentOptional", { now: comment.length, max: REPORT_COMMENT_MAX })}
        placeholder={t("reportForm.placeholder")}
        value={comment}
        onChangeText={setComment}
        maxLength={REPORT_COMMENT_MAX}
        multiline
        style={parts.area}
        error={hint}
      />
    </ConfirmSheet>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    option: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.ink100, backgroundColor: colors.surface },
    optionOn: { borderColor: colors.brand600, backgroundColor: colors.brand50 },
  }),
);
