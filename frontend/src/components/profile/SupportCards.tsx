"use client";

import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n";
import { SUPPORT_PHONE, SUPPORT_TELEGRAM } from "@/lib/contacts";
import { MenuGroup, MenuRow } from "./ProfileMenu";

/** «Стать продавцом»: отдельной роли нет — объявление может разместить любой пользователь. */
export function SellerCard() {
  const { t } = useI18n();
  return (
    <section className="rounded-card border border-brand-200 bg-brand-50 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-brand-700">
          <Icon name="store" size={20} />
        </span>
        <div className="min-w-0">
          <h2 className="font-extrabold">{t("profile.seller")}</h2>
          <p className="mt-0.5 text-sm text-ink-700">{t("profile.sellerText")}</p>
        </div>
      </div>
      <ButtonLink href="/publish" size="sm" className="mt-4 w-full">
        <Icon name="plus" size={16} /> {t("common.postAd")}
      </ButtonLink>
    </section>
  );
}

/** Поддержка: звонок и Telegram. */
export function SupportGroup() {
  const { t } = useI18n();
  return (
    <MenuGroup title={t("profile.contact")}>
      <MenuRow icon="phone" label={t("profile.support")} hint={SUPPORT_PHONE.display} href={SUPPORT_PHONE.href} />
      <MenuRow icon="send" label="Telegram" hint={SUPPORT_TELEGRAM.display} href={SUPPORT_TELEGRAM.href} external />
    </MenuGroup>
  );
}
