import type { Metadata } from "next";
import { PageTitleBar } from "@/components/layout/PageTitleBar";
import { Container } from "@/components/ui/Container";
import { NotificationsList } from "./NotificationsList";

export const metadata: Metadata = { title: "Уведомления" };

export default function NotificationsPage() {
  return (
    <>
      <PageTitleBar title="Уведомления" backHref="/" />
      <Container className="max-w-3xl py-5 sm:py-6">
        {/* на телефоне и планшете название — в PageTitleBar */}
        <h1 className="mb-5 hidden text-2xl font-extrabold tracking-tight lg:block">Уведомления</h1>
        <NotificationsList />
      </Container>
    </>
  );
}
