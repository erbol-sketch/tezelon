import type { ReactNode } from "react";
import { PageTitleBar } from "@/components/layout/PageTitleBar";
import { BackButton } from "@/components/ui/BackButton";
import { Container } from "@/components/ui/Container";

/** Раздел профиля: на телефоне и планшете — заголовок с «Назад», на десктопе — «Назад» и заголовок над содержимым. */
export function ProfileSubpage({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <>
      <PageTitleBar title={title} backHref="/profile" />
      <Container className="max-w-3xl py-5 sm:py-6">
        <div className="mb-5 hidden items-center gap-4 lg:flex">
          <BackButton fallbackHref="/profile" />
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        </div>
        {children}
      </Container>
    </>
  );
}
