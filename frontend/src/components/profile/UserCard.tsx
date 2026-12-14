"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import type { User } from "@/types/domain";

const ROLE_LABEL: Record<User["role"], string> = { user: "Пользователь", admin: "Администратор" };

function Avatar({ user }: { user: User }) {
  const [failed, setFailed] = useState(false);
  const letter = (user.name || user.username).trim().slice(0, 1).toUpperCase();
  if (user.avatar && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- аватар может лежать на любом https-хосте, next/image разрешает только Cloudinary
      <img src={user.avatar} alt="" onError={() => setFailed(true)} className="h-16 w-16 shrink-0 rounded-full bg-ink-100 object-cover" />
    );
  }
  return <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-brand-600 text-2xl font-extrabold text-white">{letter}</span>;
}

/** Карточка пользователя: аватар (или первая буква имени), имя, телефон, тип аккаунта. */
export function UserCard({ user }: { user: User }) {
  return (
    <section className="flex items-center gap-4 rounded-card border border-ink-200 bg-surface p-4 shadow-card sm:p-5" aria-label="Пользователь">
      <Avatar user={user} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-extrabold leading-tight">{user.name || user.username}</p>
        <p className="mt-0.5 truncate text-sm text-ink-500">{user.phone || "Телефон не указан"}</p>
        <Badge tone={user.role === "admin" ? "brand" : "neutral"} className="mt-2">
          {ROLE_LABEL[user.role]}
        </Badge>
      </div>
    </section>
  );
}
