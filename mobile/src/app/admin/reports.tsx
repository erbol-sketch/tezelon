import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { listReports, type Report, type ReportReason, type ReportStatus, reviewReport, type ReviewReportInput } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, Chips, parts, Toggle } from "@/components/admin/parts";
import { Button, Card, Field, T } from "@/components/ui";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { formatDate } from "@/lib/format";
import { colors } from "@/theme";
import type { AdStatus } from "@/types/domain";

const NOTE_MAX = 500;
const STATUS: Record<ReportStatus, { one: string; many: string; tone: "warning" | "neutral" | "brand" }> = {
  pending: { one: "Новая", many: "Новые", tone: "warning" },
  reviewed: { one: "Рассмотрена", many: "Рассмотрены", tone: "neutral" },
  resolved: { one: "Решена", many: "Решены", tone: "brand" },
  rejected: { one: "Отклонена", many: "Отклонены", tone: "neutral" },
};
const AD_STATUS: Record<AdStatus, string> = { pending: "На модерации", active: "Активно", rejected: "Отклонено", deleted: "Удалено", expired: "Истекло" };
const REASON: Record<ReportReason, string> = {
  spam: "Спам",
  fraud: "Мошенничество",
  offensive: "Оскорбительное содержание",
  illegal: "Незаконное содержание",
  misleading: "Вводит в заблуждение",
  wrong_location: "Неверное место",
  other: "Другое",
};
type Filter = ReportStatus | "";
const FILTERS: { value: Filter; label: string }[] = [
  ...(Object.keys(STATUS) as ReportStatus[]).map((value) => ({ value, label: STATUS[value].many })),
  { value: "", label: "Все" },
];
const DECISIONS: { value: ReviewReportInput["status"]; label: string }[] = [
  { value: "resolved", label: "Решена" },
  { value: "reviewed", label: "Рассмотрена" },
  { value: "rejected", label: "Необоснованна" },
];

const confirmRemoval = (title: string) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(
      "Снять объявление?",
      `«${title}» перестанет показываться пользователям, автор увидит причину.`,
      [
        { text: "Отмена", style: "cancel", onPress: () => resolve(false) },
        { text: "Снять", style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );

function Reports() {
  const [filter, setFilter] = useState<Filter>("pending");
  const q = usePagedQuery(`admin:reports:${filter}`, (page, signal) => listReports(page, filter || undefined, signal));
  const [target, setTarget] = useState<Report | null>(null);
  const [decision, setDecision] = useState<ReviewReportInput["status"]>("resolved");
  const [note, setNote] = useState("");
  const [remove, setRemove] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const open = (r: Report) => {
    setDecision("resolved");
    setNote("");
    setRemove(false);
    setFlash(null);
    setTarget(r);
  };

  const ad = target?.advertisement;
  const canRemove = !!ad && (ad.status === "pending" || ad.status === "active");
  const removing = canRemove && remove;

  const confirm = async () => {
    if (!target) return;
    if (removing && !(await confirmRemoval(ad.title))) return;
    const r = await reviewReport(target._id, { status: decision, resolutionNote: note.trim() || undefined, removeAdvertisement: removing || undefined });
    setTarget(null);
    setFlash(r.advertisement ? "Жалоба обработана, объявление снято." : removing ? "Жалоба обработана. Объявление к этому моменту уже не было опубликовано." : "Жалоба обработана.");
    q.refetch();
  };

  const card = (r: Report) => {
    const reported = r.advertisement;
    return (
      <Card style={{ gap: 10 }}>
        <View style={parts.row}>
          <Badge text={STATUS[r.status].one} tone={STATUS[r.status].tone} />
          <Badge text={REASON[r.reason] ?? r.reason} tone="danger" />
        </View>
        <T v="title">{reported?.title ?? "Объявление удалено"}</T>
        {reported && (
          <T v="caption">
            {AD_STATUS[reported.status]}
            {reported.reportsCount ? ` · жалоб на объявление: ${reported.reportsCount}` : ""}
          </T>
        )}
        {r.description ? <T style={{ color: colors.ink700 }}>{r.description}</T> : null}
        <T v="caption">
          {formatDate(r.createdAt)} · от {r.reportedBy ? `@${r.reportedBy.username}` : "—"}
        </T>
        {r.status !== "pending" && (
          <T v="caption">
            Решение{r.reviewedAt ? ` от ${formatDate(r.reviewedAt)}` : ""}
            {r.resolutionNote ? `: ${r.resolutionNote}` : ""}
          </T>
        )}
        <Button title={r.status === "pending" ? "Рассмотреть" : "Изменить решение"} variant={r.status === "pending" ? "primary" : "secondary"} onPress={() => open(r)} />
        {reported && (
          <Button title="Открыть объявление" icon="eye-outline" variant="ghost" onPress={() => router.push({ pathname: "/ads/[id]", params: { id: reported._id } })} />
        )}
      </Card>
    );
  };

  return (
    <>
      <AdminList
        query={q}
        renderItem={card}
        flash={flash}
        header={
          <Chips
            value={filter}
            options={FILTERS}
            onChange={(v) => {
              setFilter(v);
              setFlash(null);
            }}
          />
        }
        empty={{ icon: "flag-outline", title: "Жалоб нет", text: filter ? `В разделе «${STATUS[filter].many}» пусто.` : "Пользователи пока не отправляли жалоб." }}
      />
      {target && (
        <ConfirmSheet
          title="Решение по жалобе"
          text={ad ? `Объявление «${ad.title}»` : "Объявление удалено"}
          confirmTitle={removing ? "Сохранить и снять объявление" : "Сохранить решение"}
          danger={removing}
          onConfirm={confirm}
          onError={q.refetch}
          onClose={() => setTarget(null)}
        >
          <Chips wrap value={decision} options={DECISIONS} onChange={setDecision} />
          <Field label={`Комментарий (необязательно, ${note.length}/${NOTE_MAX})`} value={note} onChangeText={setNote} maxLength={NOTE_MAX} multiline style={parts.area} />
          {canRemove && <Toggle title="Снять объявление с публикации" value={remove} onChange={setRemove} />}
          {removing && <T v="caption">Автор увидит причину: ваш комментарий или, если он пуст, причину жалобы.</T>}
        </ConfirmSheet>
      )}
    </>
  );
}

export default function AdminReportsScreen() {
  return (
    <AdminGuard>
      <Reports />
    </AdminGuard>
  );
}
