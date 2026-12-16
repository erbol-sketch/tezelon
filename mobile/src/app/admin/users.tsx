import { useEffect, useState } from "react";
import { View } from "react-native";
import { type AdminUser, listUsers, setUserBlocked } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ConfirmSheet } from "@/components/admin/ConfirmSheet";
import { AdminList, Badge, Chips, Info, parts, Toggle } from "@/components/admin/parts";
import { Button, Card, Field, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { usePagedQuery } from "@/hooks/usePagedQuery";
import { formatDate } from "@/lib/format";

type Filter = "" | "active" | "blocked";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "", label: "Все" },
  { value: "active", label: "Активные" },
  { value: "blocked", label: "Заблокированные" },
];

function Users() {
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
        ? `Аккаунт @${target.username} заблокирован.${r.rejectedAdvertisements ? ` Снято объявлений: ${r.rejectedAdvertisements}.` : ""}`
        : `Аккаунт @${target.username} разблокирован.`,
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
          {u.role === "admin" && <Badge text="Администратор" tone="brand" />}
          {u.isBlocked && <Badge text="Заблокирован" tone="danger" />}
          {isMe && <Badge text="Это вы" />}
        </View>
        <View style={{ gap: 6 }}>
          <Info label="Email">{u.email}</Info>
          {u.phone ? <Info label="Телефон">{u.phone}</Info> : null}
          <Info label="Репутация">{u.reputationScore}</Info>
          <Info label="Регистрация">{formatDate(u.createdAt)}</Info>
          {u.isBlocked && u.blockedReason ? <Info label="Причина">{u.blockedReason}</Info> : null}
        </View>
        {canToggle && <Button title={u.isBlocked ? "Разблокировать" : "Заблокировать"} variant={u.isBlocked ? "secondary" : "danger"} onPress={() => open(u)} />}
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
            <Field label="Поиск" value={text} onChangeText={setText} maxLength={100} placeholder="Email, логин или имя" autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
            <Chips value={filter} options={FILTERS} onChange={setFilter} />
          </View>
        }
        empty={{ icon: "people-outline", title: "Никого не нашли", text: "Измените запрос или фильтр." }}
      />
      {target && (
        <ConfirmSheet
          title={blocking ? `Заблокировать @${target.username}?` : `Разблокировать @${target.username}?`}
          text={blocking ? "Вход и публикация станут недоступны, все сеансы этого аккаунта завершатся." : "Вход и публикация снова станут доступны."}
          confirmTitle={blocking ? (removeAds ? "Заблокировать и снять объявления" : "Заблокировать") : "Разблокировать"}
          danger={blocking}
          onConfirm={confirm}
          onError={q.refetch}
          onClose={() => setTarget(null)}
        >
          {blocking && (
            <>
              <Field label="Причина (необязательно)" value={reason} onChangeText={setReason} maxLength={500} multiline style={parts.area} />
              <Toggle title="Также снять все активные и ожидающие объявления" value={removeAds} onChange={setRemoveAds} />
              {removeAds && <T v="caption">Разблокировка не вернёт снятые объявления.</T>}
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
