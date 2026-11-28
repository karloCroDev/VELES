import type { Metadata } from "next";
import { WalletAccessPage } from "@/components/wallet-access-page";

export const metadata: Metadata = { title: "Novčanik i prijava · Veles" };

export default function AdminWalletPage() {
  return <WalletAccessPage role="admin" />;
}
