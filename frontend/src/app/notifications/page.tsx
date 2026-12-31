import type { Metadata } from "next";
import { PageTitleBar } from "@/components/layout/PageTitleBar";
import { Container } from "@/components/ui/Container";
import { T } from "@/i18n";
import { NotificationsList } from "./NotificationsList";

export const metadata: Metadata = { title: "Уведомления" };

export default function NotificationsPage() {
  return (
    <>
      <PageTitleBar title={<T k="notifications.title" />} backHref="/" />
      <Container className="max-w-3xl py-5 sm:py-6">
        {/* на телефоне и планшете название — в PageTitleBar */}
        <h1 className="mb-5 hidden text-2xl font-extrabold tracking-tight lg:block"><T k="notifications.title" /></h1>
        <NotificationsList />
      </Container>
    </>
  );
}
