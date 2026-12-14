import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { SUPPORT_PHONE, SUPPORT_TELEGRAM } from "@/lib/contacts";
import { MenuGroup, MenuRow } from "./ProfileMenu";

/** «Стать продавцом»: отдельной роли нет — объявление может разместить любой пользователь. */
export function SellerCard() {
  return (
    <section className="rounded-card border border-brand-200 bg-brand-50 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-brand-700">
          <Icon name="store" size={20} />
        </span>
        <div className="min-w-0">
          <h2 className="font-extrabold">Стать продавцом</h2>
          <p className="mt-0.5 text-sm text-ink-700">Разместите объявление на поверхности рядом с вами — отдельная регистрация не нужна.</p>
        </div>
      </div>
      <ButtonLink href="/publish" size="sm" className="mt-4 w-full">
        <Icon name="plus" size={16} /> Разместить объявление
      </ButtonLink>
    </section>
  );
}

/** Поддержка: звонок и Telegram. */
export function SupportGroup() {
  return (
    <MenuGroup title="Связь с нами">
      <MenuRow icon="phone" label="Поддержка" hint={SUPPORT_PHONE.display} href={SUPPORT_PHONE.href} />
      <MenuRow icon="send" label="Telegram" hint={SUPPORT_TELEGRAM.display} href={SUPPORT_TELEGRAM.href} external />
    </MenuGroup>
  );
}
