"use client";

import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/Icon";
import { useApiQuery } from "@/hooks/useApiQuery";
import { countPendingAdvertisements, countPendingLocations, countReports, countUsers } from "@/services/admin.service";

/** Сводка из существующих списков /admin/* (meta.total), без отдельного API статистики. */
export function AdminDashboard() {
  const pendingAds = useApiQuery("admin:count:ads", countPendingAdvertisements);
  const pendingReports = useApiQuery("admin:count:reports:pending", () => countReports("pending"));
  const pendingLocations = useApiQuery("admin:count:locations", countPendingLocations);
  const users = useApiQuery("admin:count:users", countUsers);

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Объявления на модерации" query={pendingAds} icon="clock" href="/admin/moderation" accent />
        <Stat label="Новые жалобы" query={pendingReports} icon="flag" href="/admin/reports" accent />
        <Stat label="Поверхности на проверке" query={pendingLocations} icon="pin" href="/admin/locations" accent />
        <Stat label="Пользователей" query={users} icon="user" href="/admin/users" />
      </ul>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4">
        <Section href="/admin/moderation" icon="shield" title="Модерация объявлений" text="Проверьте новые объявления: одобрите или отклоните с указанием причины." />
        <Section href="/admin/reports" icon="flag" title="Жалобы" text="Жалобы пользователей на объявления: рассмотрите, закройте или снимите объявление." />
        <Section href="/admin/locations" icon="pin" title="Поверхности" text="Новые поверхности от пользователей: подтвердите или отклоните размещение." />
        <Section href="/admin/users" icon="user" title="Пользователи" text="Поиск пользователей, блокировка и разблокировка." />
        <Section href="/admin/notifications" icon="megaphone" title="Рассылка" text="Уведомление всем пользователям внутри приложения." />
      </div>
    </>
  );
}

function Stat({ label, query, icon, href, accent }: { label: string; query: { data?: number; error?: unknown; loading: boolean }; icon: IconName; href?: string; accent?: boolean }) {
  const value = query.loading ? null : query.error != null ? "—" : String(query.data ?? 0);
  const body = (
    <>
      <span className={accent && query.data ? "text-brand-700" : "text-ink-400"}>
        <Icon name={icon} size={20} />
      </span>
      <span className="mt-2 block text-2xl font-extrabold tabular-nums sm:text-3xl">
        {value ?? <span className="inline-block h-8 w-12 animate-pulse rounded bg-ink-100 align-middle" aria-label="Загрузка" />}
      </span>
      <span className="mt-0.5 block text-xs font-semibold text-ink-500 sm:text-sm">{label}</span>
    </>
  );
  const cls = "block h-full rounded-card border border-ink-200 bg-surface p-4 shadow-card";
  return <li>{href ? <Link href={href} className={`${cls} transition-colors hover:border-brand-200`}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
}

function Section({ href, icon, title, text }: { href: string; icon: IconName; title: string; text: string }) {
  return (
    <Link href={href} className="flex items-start gap-4 rounded-card border border-ink-200 bg-surface p-5 shadow-card transition-colors hover:border-brand-200">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-control bg-brand-50 text-brand-700">
        <Icon name={icon} size={22} />
      </span>
      <span>
        <span className="block font-extrabold">{title}</span>
        <span className="mt-1 block text-sm text-ink-500">{text}</span>
      </span>
    </Link>
  );
}
