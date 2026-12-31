import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { getReport, listReports, type Report, type ReportStatus, reviewReport, type ReviewReportInput } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, Chips, Info, parts } from "@/components/admin/parts";
import { FormMessage } from "@/components/Form";
import { Button, Card, Field, T } from "@/components/ui";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { useQuery } from "@/hooks/useQuery";
import { errorMessage, type MessageKey, useI18n } from "@/i18n";
import { isReportFinal } from "@/i18n/shared/report";
import { radius, themed, useTheme } from "@/theme";

const NOTE_MAX = 500;
const TONE: Record<ReportStatus, "warning" | "neutral" | "brand" | "danger"> = { pending: "warning", reviewed: "neutral", resolved: "brand", rejected: "neutral" };
type Filter = ReportStatus | "";
const FILTERS: Filter[] = ["", "pending", "reviewed", "resolved", "rejected"];

/** Действие администратора: смена статуса жалобы и, для remove, удаление объявления. */
type Action = "review" | "reject" | "remove" | "confirm";
const ACTION: Record<Action, { input: Pick<ReviewReportInput, "status" | "removeAdvertisement">; label: MessageKey; done: MessageKey }> = {
  review: { input: { status: "reviewed" }, label: "report.actReview", done: "report.doneReviewed" },
  reject: { input: { status: "rejected" }, label: "report.actReject", done: "report.doneRejected" },
  remove: { input: { status: "resolved", removeAdvertisement: true }, label: "report.actRemove", done: "report.doneRemoved" },
  confirm: { input: { status: "resolved" }, label: "report.actConfirm", done: "report.done" },
};

const adIsLive = (r: Report) => !!r.advertisement && (r.advertisement.status === "active" || r.advertisement.status === "pending");

/** Доступные действия: окончательные решения не меняются. */
const actionsFor = (r: Report): Action[] => {
  if (isReportFinal(r.status)) return [];
  const resolve: Action = adIsLive(r) ? "remove" : "confirm";
  return r.status === "pending" ? ["review", "reject", resolve] : ["reject", resolve];
};

function Details({ id }: { id: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { colors } = useTheme();
  const q = useQuery(`admin:report:${id}`, (signal) => getReport(id, signal));
  if (q.loading && !q.data) return <ActivityIndicator color={colors.brandFg} />;
  if (q.error || !q.data) return <FormMessage text={q.error ? errorMessage(q.error, t, "admin") : null} />;
  const d = q.data;
  const ad = d.advertisement;
  return (
    <View style={{ gap: 8 }}>
      {ad && (
        <>
          <T v="label">{t("report.adContent")}</T>
          {ad.description ? <T style={{ color: colors.ink700 }}>{ad.description}</T> : null}
          {ad.category && <Info label={t("category.one")}>{ad.category.name}</Info>}
          {ad.location && <Info label={t("ad.place")}>{[ad.location.name, ad.location.address].filter(Boolean).join(", ")}</Info>}
          {ad.moderation?.reason && <Info label={t("report.decision")}>{ad.moderation.reason}</Info>}
          <T v="caption">{t("report.otherReports", d.advertisementReports)}</T>
        </>
      )}
      <T v="label">{t("report.history")}</T>
      {d.history.map((h, i) => (
        <T key={`${h.at}-${i}`} v="caption">
          {`${i18n.date(h.at)} · ${t(`report.${h.status}`)} · ${h.by ? `@${h.by.username}` : "—"}${h.note ? ` · ${h.note}` : ""}${h.advertisementRemoved ? ` · ${t("report.adRemoved")}` : ""}`}
        </T>
      ))}
    </View>
  );
}

function Reports() {
  const i18n = useI18n();
  const { t } = i18n;
  const { colors } = useTheme();
  const styles = useStyles();
  const [filter, setFilter] = useState<Filter>("pending");
  const q = usePagedQuery(`admin:reports:${filter}`, (page, signal) => listReports(page, filter || undefined, signal));
  const [target, setTarget] = useState<{ report: Report; action: Action } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [flash, setFlash] = useState<string | null>(null);

  const open = (report: Report, action: Action) => {
    setNote("");
    setFlash(null);
    setTarget({ report, action });
  };

  const confirm = async () => {
    if (!target) return;
    const { report, action } = target;
    const r = await reviewReport(report._id, { ...ACTION[action].input, resolutionNote: note.trim() || undefined });
    setTarget(null);
    setFlash(t(action === "remove" && r.advertisementAlreadyInactive ? "report.doneNotActive" : ACTION[action].done));
    q.refetch();
  };

  const card = (r: Report) => {
    const ad = r.advertisement;
    const image = ad?.imageUrl ?? ad?.captureImage?.url;
    const owner = r.advertisementOwner ?? ad?.user;
    return (
      <Card style={{ gap: 10 }}>
        <View style={parts.row}>
          <Badge text={t(`report.${r.status}`)} tone={TONE[r.status]} />
          <Badge text={t(`report.reason.${r.reason}`)} tone="danger" />
        </View>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={styles.thumb}>
            {image ? <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Ionicons name="image-outline" size={24} color={colors.ink300} />}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="title">{ad?.title ?? t("ad.deleted")}</T>
            {ad && (
              <T v="caption">
                {t(`adStatus.${ad.status}`)}
                {ad.reportsCount ? ` · ${t("report.adReports", { n: ad.reportsCount })}` : ""}
              </T>
            )}
            <T v="caption">{t("report.author", { user: owner ? `@${owner.username}` : "—" })}</T>
          </View>
        </View>
        <T style={{ color: r.description ? colors.ink700 : colors.ink500 }}>{r.description || t("report.noComment")}</T>
        <T v="caption">
          {t("report.dateFrom", { date: i18n.date(r.createdAt), user: r.reportedBy ? `@${r.reportedBy.username}` : "—" })}
        </T>
        {r.status !== "pending" && (
          <T v="caption">
            {r.reviewedAt ? t("report.decisionOn", { date: i18n.date(r.reviewedAt) }) : t("report.decision")}
            {r.reviewedBy ? ` · @${r.reviewedBy.username}` : ""}
            {r.resolutionNote ? `: ${r.resolutionNote}` : ""}
          </T>
        )}
        {r.advertisementRemoved && <T v="caption" style={{ color: colors.danger600 }}>{t("report.adRemoved")}</T>}
        {isReportFinal(r.status) && <T v="caption">{t("report.final")}</T>}

        {expanded === r._id && <Details id={r._id} />}

        {actionsFor(r).map((a) => (
          <Button
            key={a}
            title={t(ACTION[a].label)}
            variant={a === "remove" ? "danger" : a === "review" ? "primary" : "secondary"}
            onPress={() => open(r, a)}
          />
        ))}
        <View style={parts.actions}>
          <Button
            title={expanded === r._id ? t("report.hideDetails") : t("report.details")}
            icon="information-circle-outline"
            variant="ghost"
            style={{ flex: 1 }}
            onPress={() => setExpanded(expanded === r._id ? null : r._id)}
          />
          {ad && (
            <Button title={t("report.openAd")} icon="eye-outline" variant="ghost" style={{ flex: 1 }} onPress={() => router.push({ pathname: "/ads/[id]", params: { id: ad._id } })} />
          )}
        </View>
      </Card>
    );
  };

  const action = target?.action;
  const title = target?.report.advertisement?.title ?? t("ad.deleted");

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
      {target && action && (
        <ConfirmSheet
          title={action === "remove" ? t("report.removeTitle") : t(ACTION[action].label)}
          text={action === "remove" ? t("report.removeText", { title }) : action === "confirm" ? t("report.actConfirmNote") : title}
          confirmTitle={action === "remove" ? t("report.removeConfirm") : t(ACTION[action].label)}
          danger={action === "remove"}
          onConfirm={confirm}
          onError={q.refetch}
          onClose={() => setTarget(null)}
        >
          <Field label={t("report.note", { now: note.length, max: NOTE_MAX })} value={note} onChangeText={setNote} maxLength={NOTE_MAX} multiline style={parts.area} />
          {action === "remove" && <T v="caption">{t("report.removeNote")}</T>}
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

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    thumb: { width: 64, height: 64, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.ink50, alignItems: "center", justifyContent: "center" },
  }),
);
