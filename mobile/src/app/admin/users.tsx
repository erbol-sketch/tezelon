import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { type AdminUser, listUsers, setUserBlocked } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, Chips, Info, parts, Toggle } from "@/components/admin/parts";
import { Button, Card, Field, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { type MessageKey, useI18n } from "@/i18n";

type Filter = "" | "active" | "blocked";
const FILTERS: { value: Filter; label: MessageKey }[] = [
  { value: "", label: "common.all" },
  { value: "active", label: "users.activeMany" },
  { value: "blocked", label: "users.blockedMany" },
];

function Users() {
  const i18n = useI18n();
  const { t } = i18n;
  const { user: me } = useAuth();
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("");
  const [target, setTarget] = useState<AdminUser | null>(null);
  const [reason, setReason] = useState("");
  const [removeAds, setRemoveAds] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const q = usePagedQuery(`admin:users:${filter}:${search}`, (page, signal) =>
    listUsers(page, { q: search || undefined, isBlocked: filter === "" ? undefined : filter === "blocked" }, signal),
  );

  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 400);
    return () => clearTimeout(t);
  }, [text]);

  const open = (u: AdminUser) => {
    setReason("");
    setRemoveAds(false);
    setFlash(null);
    setTarget(u);
  };

  const blocking = !!target && !target.isBlocked;

  const confirm = async () => {
    if (!target) return;
    const r = await setUserBlocked(target._id, blocking ? { isBlocked: true, reason: reason.trim() || undefined, removeAdvertisements: removeAds || undefined } : { isBlocked: false });
    setTarget(null);
    setFlash(
      blocking
        ? t(r.rejectedAdvertisements ? "users.blockedDoneAds" : "users.blockedDone", { user: `@${target.username}`, n: r.rejectedAdvertisements })
        : t("users.unblockedDone", { user: `@${target.username}` }),
    );
    q.refetch();
  };

  const card = (u: AdminUser) => {
    const isMe = u._id === me?._id;
    // backend запрещает блокировать себя и администраторов
    const canToggle = !isMe && (u.isBlocked || u.role !== "admin");
    return (
      <Card style={{ gap: 10 }}>
        <T v="title">{u.name || u.username}</T>
        <View style={parts.row}>
          <T v="caption">@{u.username}</T>
          {u.role === "admin" && <Badge text={t("profile.roleAdmin")} tone="brand" />}
          {u.isBlocked && <Badge text={t("users.blocked")} tone="danger" />}
          {isMe && <Badge text={t("users.you")} />}
        </View>
        <View style={{ gap: 6 }}>
          <Info label="Email">{u.email}</Info>
          {u.phone ? <Info label={t("common.phone")}>{u.phone}</Info> : null}
          <Info label={t("admin.reputation")}>{u.reputationScore}</Info>
          <Info label={t("users.registered")}>{i18n.date(u.createdAt)}</Info>
          {u.isBlocked && u.blockedReason ? <Info label={t("admin.reason")}>{u.blockedReason}</Info> : null}
        </View>
        <Button title={t("wallet.title")} icon="wallet-outline" variant="secondary" onPress={() => router.push({ pathname: "/admin/user/[id]", params: { id: u._id } })} />
        {canToggle && <Button title={u.isBlocked ? t("users.unblock") : t("users.block")} variant={u.isBlocked ? "secondary" : "danger"} onPress={() => open(u)} />}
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
          <View style={{ gap: 12 }}>
            <Field label={t("search.short")} value={text} onChangeText={setText} maxLength={100} placeholder={t("users.placeholder")} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
            <Chips value={filter} options={FILTERS.map((f) => ({ ...f, label: t(f.label) }))} onChange={setFilter} />
          </View>
        }
        empty={{ icon: "people-outline", title: t("users.nobody"), text: t("users.nobodyText") }}
      />
      {target && (
        <ConfirmSheet
          title={blocking ? t("users.blockTitle", { user: `@${target.username}` }) : t("users.unblockTitle", { user: `@${target.username}` })}
          text={blocking ? t("users.blockText") : t("users.unblockText")}
          confirmTitle={blocking ? (removeAds ? t("users.blockRemove") : t("users.block")) : t("users.unblock")}
          danger={blocking}
          onConfirm={confirm}
          onError={q.refetch}
          onClose={() => setTarget(null)}
        >
          {blocking && (
            <>
              <Field label={t("users.reasonOptional")} value={reason} onChangeText={setReason} maxLength={500} multiline style={parts.area} />
              <Toggle title={t("users.removeAds")} value={removeAds} onChange={setRemoveAds} />
              {removeAds && <T v="caption">{t("users.removeNote")}</T>}
            </>
          )}
        </ConfirmSheet>
      )}
    </>
  );
}

export default function AdminUsersScreen() {
  return (
    <AdminGuard>
      <Users />
    </AdminGuard>
  );
}
