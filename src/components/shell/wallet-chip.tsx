"use client";

import { useAccountModal, useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount, useChainId, useReadContract } from "wagmi";
import { MaterialIcon } from "@/components/ui";
import {
  formatMeurcDisplay,
  getConfiguredMockEurcAddress,
  mockEurcAbi,
} from "@/lib/meurc";
import { ANVIL_CHAIN_ID, SEPOLIA_CHAIN_ID, formatWalletAddress } from "@/lib/web3-config";
import { cn } from "@/lib/utils";

function shortNetworkName(chainId: number | undefined): string {
  if (chainId === SEPOLIA_CHAIN_ID) return "Sepolia";
  if (chainId === ANVIL_CHAIN_ID) return "Anvil";
  return "Nepodržana mreža";
}

/**
 * Figma "Wallet Chip" (29:352): connected MetaMask account pinned to the bottom of the Sidebar
 * ("0xa90c…41f7 / Sepolia · 1.240 mEURC"). Opens RainbowKit's connect modal when disconnected
 * and the account modal when connected.
 */
export function WalletChip({ className }: { className?: string }) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { openConnectModal } = useConnectModal();
  const { openAccountModal } = useAccountModal();

  const meurcAddress = getConfiguredMockEurcAddress(chainId);
  const { data: balance } = useReadContract({
    address: meurcAddress ?? undefined,
    chainId,
    abi: mockEurcAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(isConnected && address && meurcAddress) },
  });

  const title = isConnected && address ? formatWalletAddress(address) : "Poveži novčanik";
  const subtitle = isConnected
    ? `${shortNetworkName(chainId)}${typeof balance === "bigint" ? ` · ${formatMeurcDisplay(balance, 0)}` : ""}`
    : "MetaMask · Sepolia";

  return (
    <button
      type="button"
      onClick={() => (isConnected ? openAccountModal?.() : openConnectModal?.())}
      className={cn(
        "flex w-full cursor-pointer items-center gap-2 rounded-md p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]",
        className
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-hairline-soft bg-surface-soft text-ink">
        <MaterialIcon name="account_balance_wallet" size="sm" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col overflow-hidden whitespace-nowrap">
        <span className="type-body-xs truncate text-ink">{title}</span>
        <span className="type-caption-sm truncate text-body">{subtitle}</span>
      </span>
      <MaterialIcon name="keyboard_arrow_down" size="sm" className="text-body" />
    </button>
  );
}
