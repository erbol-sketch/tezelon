import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { listReports, type Report, type ReportStatus, reviewReport, type ReviewReportInput } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, Chips, parts, Toggle } from "@/components/admin/parts";
import { Button, Card, Field, T } from "@/components/ui";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { type MessageKey, type Translate, useI18n } from "@/i18n";
import { useTheme } from "@/theme";

const NOTE_MAX = 500;
const TONE: Record<ReportStatus, "warning" | "neutral" | "brand"> = { pending: "warning", reviewed: "neutral", resolved: "brand", rejected: "neutral" };
type Filter = ReportStatus | "";
const FILTERS: Filter[] = ["pending", "reviewed", "resolved", "rejected", ""];
const DECISIONS: { value: ReviewReportInput["status"]; label: MessageKey }[] = [
  { value: "resolved", label: "report.resolved" },
  { value: "reviewed", label: "report.reviewed" },
  { value: "rejected", label: "report.unfounded" },
];

const confirmRemoval = (t: Translate, title: string) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(
      t("report.removeTitle"),
      t("report.removeText", { title }),
      [
        { text: t("common.cancel"), style: "cancel", onPress: () => resolve(false) },
        { text: t("report.removeConfirm"), style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );

function Reports() {
  const i18n = useI18n();
  const { t } = i18n;
  const { colors } = useTheme();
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
    if (removing && !(await confirmRemoval(t, ad.title))) return;
    const r = await reviewReport(target._id, { status: decision, resolutionNote: note.trim() || undefined, removeAdvertisement: removing || undefined });
    setTarget(null);
    setFlash(r.advertisement ? t("report.doneRemoved") : removing ? t("report.doneNotActive") : t("report.done"));
    q.refetch();
  };

  const card = (r: Report) => {
    const reported = r.advertisement;
    return (
      <Card style={{ gap: 10 }}>
        <View style={parts.row}>
          <Badge text={t(`report.${r.status}`)} tone={TONE[r.status]} />
          <Badge text={t(`report.reason.${r.reason}`)} tone="danger" />
        </View>
        <T v="title">{reported?.title ?? t("ad.deleted")}</T>
        {reported && (
          <T v="caption">
            {t(`adStatus.${reported.status}`)}
            {reported.reportsCount ? ` · ${t("report.adReports", { n: reported.reportsCount })}` : ""}
          </T>
        )}
        {r.description ? <T style={{ color: colors.ink700 }}>{r.description}</T> : null}
        <T v="caption">
          {t("report.dateFrom", { date: i18n.date(r.createdAt), user: r.reportedBy ? `@${r.reportedBy.username}` : "—" })}
        </T>
        {r.status !== "pending" && (
          <T v="caption">
            {r.reviewedAt ? t("report.decisionOn", { date: i18n.date(r.reviewedAt) }) : t("report.decision")}
            {r.resolutionNote ? `: ${r.resolutionNote}` : ""}
          </T>
        )}
        <Button title={r.status === "pending" ? t("report.review") : t("report.change")} variant={r.status === "pending" ? "primary" : "secondary"} onPress={() => open(r)} />
        {reported && (
          <Button title={t("publish.openAd")} icon="eye-outline" variant="ghost" onPress={() => router.push({ pathname: "/ads/[id]", params: { id: reported._id } })} />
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
            options={FILTERS.map((value) => ({ value, label: t(value ? `report.many.${value}` : "common.all") }))}
            onChange={(v) => {
              setFilter(v);
              setFlash(null);
            }}
          />
        }
        empty={{ icon: "flag-outline", title: t("report.none"), text: filter ? t("report.noneIn", { name: t(`report.many.${filter}`) }) : t("report.noneAll") }}
      />
      {target && (
        <ConfirmSheet
          title={t("report.sheetTitle")}
          text={ad ? t("report.sheetAd", { title: ad.title }) : t("ad.deleted")}
          confirmTitle={removing ? t("report.saveRemove") : t("report.save")}
          danger={removing}
          onConfirm={confirm}
          onError={q.refetch}
          onClose={() => setTarget(null)}
        >
          <Chips wrap value={decision} options={DECISIONS.map((d) => ({ ...d, label: t(d.label) }))} onChange={setDecision} />
          <Field label={t("report.note", { now: note.length, max: NOTE_MAX })} value={note} onChangeText={setNote} maxLength={NOTE_MAX} multiline style={parts.area} />
          {canRemove && <Toggle title={t("report.remove")} value={remove} onChange={setRemove} />}
          {removing && <T v="caption">{t("report.removeNote")}</T>}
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
