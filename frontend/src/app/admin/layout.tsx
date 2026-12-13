import type { Metadata } from "next";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { AdminNav } from "@/components/admin/AdminNav";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = { title: { default: "Администрирование", template: "%s · Админ · TezElon" }, robots: { index: false, follow: false } };

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Container className="max-w-5xl py-6 sm:py-8">
      <AdminGuard>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight sm:text-2xl">
            <Icon name="shield" size={24} className="text-brand-700" /> Администрирование
          </h1>
          <AdminNav />
        </div>
        {children}
      </AdminGuard>
    </Container>
  );
}
