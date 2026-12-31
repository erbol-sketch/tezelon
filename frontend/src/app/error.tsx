"use client";

import { useEffect } from "react";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n";

/**
 * Ошибка страницы: вместо встроенного экрана Next «This page couldn't load» — сообщение внутри макета
 * (шапка и нижняя навигация остаются) и «Повторить» без перезагрузки всего сайта.
 */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Container className="py-12">
      <div role="alert" className="mx-auto flex max-w-md flex-col items-center rounded-card border border-ink-200 bg-surface px-6 py-10 text-center shadow-card">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-danger-50 text-danger-600">
          <Icon name="x" size={24} />
        </span>
        <h1 className="mt-3 text-lg font-extrabold">{t("error.page")}</h1>
        <p className="mt-1 text-sm text-ink-500">{t("error.checkInternet")}</p>
        <button type="button" onClick={() => retry()} className="mt-5 rounded-control bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-hover">
          {t("common.retry")}
        </button>
      </div>
    </Container>
  );
}
