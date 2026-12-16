import { useState } from "react";
import { Linking, View } from "react-native";
import { listPendingLocations, type PendingLocation, setLocationDecision } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, Info, parts } from "@/components/admin/parts";
import { Button, Card, T } from "@/components/ui";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { formatDate, SURFACE_TYPE_LABEL } from "@/lib/format";
import { colors } from "@/theme";

type Decision = "approve" | "reject";

function Locations() {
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
    setFlash(`Поверхность «${location.name}» ${decision === "approve" ? "подтверждена" : "отклонена"}.`);
    q.refetch();
  };

  const card = (l: PendingLocation) => {
    const [lng, lat] = l.coordinates.coordinates;
    return (
      <Card style={{ gap: 12 }}>
        <View style={parts.row}>
          <Badge tone="brand" text={SURFACE_TYPE_LABEL[l.surfaceType]} />
          {l.kind === "group" && <Badge text="Группа" />}
          <T v="caption">{formatDate(l.createdAt)}</T>
        </View>
        <T v="title">{l.name}</T>
        {l.description ? <T style={{ color: colors.ink700 }}>{l.description}</T> : null}
        <View style={{ gap: 6 }}>
          {l.address ? <Info label="Адрес">{l.address}</Info> : null}
          <Info label="Автор">{l.createdBy ? `${l.createdBy.name} @${l.createdBy.username}` : "—"}</Info>
          <Info label="Вместимость">{`до ${l.maxAdvertisements} объявлений`}</Info>
          <Info label="Координаты">{`${lat.toFixed(6)}, ${lng.toFixed(6)}`}</Info>
        </View>
        <View style={parts.actions}>
          <Button title="Подтвердить" style={parts.grow} onPress={() => open(l, "approve")} />
          <Button title="Отклонить" variant="danger" style={parts.grow} onPress={() => open(l, "reject")} />
        </View>
        <Button
          title="Показать на карте"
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
      <AdminList query={q} renderItem={card} flash={flash} empty={{ icon: "location-outline", title: "Очередь пуста", text: "Новых поверхностей на подтверждении нет." }} />
      {target && (
        <ConfirmSheet
          title={rejecting ? "Отклонить поверхность?" : "Подтвердить поверхность?"}
          text={rejecting ? `Размещать объявления на «${target.location.name}» будет нельзя.` : `На «${target.location.name}» можно будет размещать объявления.`}
          confirmTitle={rejecting ? "Отклонить" : "Подтвердить"}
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
