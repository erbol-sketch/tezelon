import { useState } from "react";
import { Linking, View } from "react-native";
import { listPendingLocations, type PendingLocation, setLocationDecision } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, Info, parts } from "@/components/admin/parts";
import { Button, Card, T } from "@/components/ui";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { placeName, useI18n } from "@/i18n";
import { useTheme } from "@/theme";

type Decision = "approve" | "reject";

function Locations() {
  const i18n = useI18n();
  const { t } = i18n;
  const { colors } = useTheme();
  const q = usePagedQuery("admin:locations", listPendingLocations);
  const [target, setTarget] = useState<{ location: PendingLocation; decision: Decision } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const open = (location: PendingLocation, decision: Decision) => {
    setFlash(null);
    setTarget({ location, decision });
  };

  const confirm = async () => {
    if (!target) return;
    const { location, decision } = target;
    await setLocationDecision(location._id, decision);
    setTarget(null);
    setFlash(t(decision === "approve" ? "loc.approved" : "loc.rejected", { name: placeName(t, location.name) }));
    q.refetch();
  };

  const card = (l: PendingLocation) => {
    const [lng, lat] = l.coordinates.coordinates;
    return (
      <Card style={{ gap: 12 }}>
        <View style={parts.row}>
          <Badge tone="brand" text={t(`surface.${l.surfaceType}`)} />
          {l.kind === "group" && <Badge text={t("loc.group")} />}
          <T v="caption">{i18n.date(l.createdAt)}</T>
        </View>
        <T v="title">{placeName(t, l.name)}</T>
        {l.description ? <T style={{ color: colors.ink700 }}>{l.description}</T> : null}
        <View style={{ gap: 6 }}>
          {l.address ? <Info label={t("loc.address")}>{l.address}</Info> : null}
          <Info label={t("ad.author")}>{l.createdBy ? `${l.createdBy.name} @${l.createdBy.username}` : "—"}</Info>
          <Info label={t("loc.capacity")}>{t("loc.upTo", { n: l.maxAdvertisements })}</Info>
          <Info label={t("loc.coords")}>{`${lat.toFixed(6)}, ${lng.toFixed(6)}`}</Info>
        </View>
        <View style={parts.actions}>
          <Button title={t("admin.confirm")} style={parts.grow} onPress={() => open(l, "approve")} />
          <Button title={t("admin.reject")} variant="danger" style={parts.grow} onPress={() => open(l, "reject")} />
        </View>
        <Button
          title={t("ad.showOnMap")}
          icon="map-outline"
          variant="ghost"
          onPress={() => Linking.openURL(`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`).catch(() => undefined)}
        />
      </Card>
    );
  };

  const rejecting = target?.decision === "reject";
  return (
    <>
      <AdminList query={q} renderItem={card} flash={flash} empty={{ icon: "location-outline", title: t("admin.queueEmpty"), text: t("loc.empty") }} />
      {target && (
        <ConfirmSheet
          title={rejecting ? t("loc.rejectTitle") : t("loc.approveTitle")}
          text={rejecting ? t("loc.rejectText", { name: placeName(t, target.location.name) }) : t("loc.approveText", { name: placeName(t, target.location.name) })}
          confirmTitle={rejecting ? t("admin.reject") : t("admin.confirm")}
          danger={rejecting}
          onConfirm={confirm}
          onError={q.refetch}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  );
}

export default function AdminLocationsScreen() {
  return (
    <AdminGuard>
      <Locations />
    </AdminGuard>
  );
}
