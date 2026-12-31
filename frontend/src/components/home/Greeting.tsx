"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";

/** Имя для приветствия: первое слово имени из профиля; пустое имя не показываем. */
const firstName = (name?: string) => name?.trim().split(/\s+/)[0] || "";

/**
 * «Привет, Имя!» для вошедшего пользователя (имя из AuthProvider — обновляется после правки профиля),
 * «Добро пожаловать!» для гостя. Пока профиль загружается, строка занимает место, но не видна — без скачка.
 */
export function Greeting({ className }: { className?: string }) {
  const { t } = useI18n();
  const { status, user } = useAuth();
  const name = firstName(user?.name);
  const title = status === "authenticated" ? (name ? t("home.helloName", { name }) : t("home.hello")) : t("home.welcome");
  return (
    <div className={className}>
      <p className={cn("truncate text-xl font-extrabold leading-tight tracking-tight sm:text-2xl lg:text-3xl", status === "loading" && "invisible")}>{title}</p>
      <p className="mt-0.5 truncate text-sm font-medium text-ink-500">{t("home.subtitleWeb")}</p>
    </div>
  );
}

function GreetingOnHome({ className }: { className?: string }) {
  return usePathname() === "/" ? <Greeting className={className} /> : null;
}

/** Приветствие в шапке — только на главной. */
export function HeaderGreeting({ className }: { className?: string }) {
  return (
    <Suspense fallback={null}>
      <GreetingOnHome className={className} />
    </Suspense>
  );
}
