import { getWallet } from "@/api/wallet";
import { useAuth } from "./useAuth";
import { useRefetchOnReturn } from "./usePagedQuery";
import { useQuery } from "./useQuery";

/** Баланс текущего пользователя; обновляется при каждом возвращении на экран (после пополнения или списания). */
export function useWallet() {
  const { status, user } = useAuth();
  const q = useQuery(status === "authenticated" ? `wallet:${user?._id ?? "me"}` : null, (signal) => getWallet(signal));
  useRefetchOnReturn(q.refetch);
  return q;
}
