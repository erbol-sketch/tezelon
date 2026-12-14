"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/cn";

/** Имя для приветствия: первое слово имени из профиля; пустое имя не показываем. */
const firstName = (name?: string) => name?.trim().split(/\s+/)[0] || "";

/**
 * «Привет, Имя!» для вошедшего пользователя (имя из AuthProvider — обновляется после правки профиля),
 * «Добро пожаловать!» для гостя. Пока профиль загружается, строка занимает место, но не видна — без скачка.
 */
export function Greeting({ className }: { className?: string }) {
  const { status, user } = useAuth();
  const name = firstName(user?.name);
  const title = status === "authenticated" ? (name ? `Привет, ${name}!` : "Привет!") : "Добро пожаловать!";
  return (
    <div className={className}>
      <p className={cn("truncate text-xl font-extrabold leading-tight tracking-tight sm:text-2xl lg:text-3xl", status === "loading" && "invisible")}>{title}</p>
      <p className="mt-0.5 truncate text-sm font-medium text-ink-500">Найдите то, что висит на улицах вашего города</p>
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
