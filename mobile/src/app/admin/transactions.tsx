import { AdminGuard } from "@/components/admin/AdminGuard";
import { AdminTxList } from "@/components/admin/TxList";

/** Все операции кошельков. */
export default function AdminTransactionsScreen() {
  return (
    <AdminGuard>
      <AdminTxList />
    </AdminGuard>
  );
}
