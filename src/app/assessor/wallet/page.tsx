import type { Metadata } from "next";
import { WalletAccessPage } from "@/components/wallet-access-page";

export const metadata: Metadata = { title: "Novčanik i prijava · Veles" };

export default function AssessorWalletPage() {
  return <WalletAccessPage role="assessor" />;
}
