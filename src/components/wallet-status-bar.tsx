"use client";

import * as React from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import {
  useAccount,
  useChainId,
  useConnect,
  useDisconnect,
  useSwitchChain,
} from "wagmi";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  MaterialIcon,
} from "@/components/ui";
import {
  ANVIL_CHAIN_ID,
  SEPOLIA_CHAIN_ID,
  formatWalletAddress,
  getChainMetadata,
  isSupportedChainId,
  normalizeWalletAddress,
} from "@/lib/web3-config";

export interface WalletViewStateInput {
  address?: string | null;
  isConnected: boolean;
  chainId?: number | null;
}

export interface WalletViewState {
  status: "disconnected" | "connected-supported" | "connected-unsupported";
  checksummedAddress: `0x${string}` | null;
  shortAddress: string;
  chainId: number | null;
  chainName: string;
  networkBadgeLabel: string;
  isSupportedNetwork: boolean;
  targetSwitchChainId: number;
  targetSwitchLabel: string;
}

export function deriveWalletViewState({
  address,
  isConnected,
  chainId,
}: WalletViewStateInput): WalletViewState {
  if (!isConnected || !address) {
    return {
      status: "disconnected",
      checksummedAddress: null,
      shortAddress: "",
      chainId: null,
      chainName: "Not Connected",
      networkBadgeLabel: "Not Connected",
      isSupportedNetwork: false,
      targetSwitchChainId: ANVIL_CHAIN_ID,
      targetSwitchLabel: "Switch to Anvil",
    };
  }

  let checksummedAddress: `0x${string}` | null = null;
  try {
    checksummedAddress = normalizeWalletAddress(address);
  } catch {
    return {
      status: "disconnected",
      checksummedAddress: null,
      shortAddress: "",
      chainId: null,
      chainName: "Not Connected",
      networkBadgeLabel: "Not Connected",
      isSupportedNetwork: false,
      targetSwitchChainId: ANVIL_CHAIN_ID,
      targetSwitchLabel: "Switch to Anvil",
    };
  }

  const shortAddress = formatWalletAddress(checksummedAddress);
  const meta = getChainMetadata(chainId);

  if (isSupportedChainId(chainId)) {
    const isAnvil = chainId === ANVIL_CHAIN_ID;
    return {
      status: "connected-supported",
      checksummedAddress,
      shortAddress,
      chainId,
      chainName: meta.name,
      networkBadgeLabel: `${meta.name} · ${chainId}`,
      isSupportedNetwork: true,
      targetSwitchChainId: isAnvil ? SEPOLIA_CHAIN_ID : ANVIL_CHAIN_ID,
      targetSwitchLabel: isAnvil ? "Switch to Sepolia" : "Switch to Anvil",
    };
  }

  return {
    status: "connected-unsupported",
    checksummedAddress,
    shortAddress,
    chainId: chainId ?? null,
    chainName: meta.name,
    networkBadgeLabel: "Unsupported Network",
    isSupportedNetwork: false,
    targetSwitchChainId: ANVIL_CHAIN_ID,
    targetSwitchLabel: "Switch to Anvil",
  };
}

export function WalletStatusBar() {
  const { address, isConnected, chainId: accountChainId } = useAccount();
  const fallbackChainId = useChainId();
  const { connect, connectors, isPending: isConnectPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitchPending } = useSwitchChain();
  const { openConnectModal } = useConnectModal();

  const viewState = deriveWalletViewState({
    address,
    isConnected,
    chainId: accountChainId ?? fallbackChainId,
  });

  const handleConnect = () => {
    if (openConnectModal) {
      openConnectModal();
      return;
    }
    const primaryConnector = connectors[0];
    if (primaryConnector) {
      connect({ connector: primaryConnector });
    }
  };

  if (viewState.status === "disconnected") {
    return (
      <div
        className="flex flex-wrap items-center gap-2.5"
        data-testid="wallet-status-disconnected"
      >
        <Badge variant="outline" className="gap-1.5 normal-case">
          <MaterialIcon name="account_balance_wallet" size="xs" />
          <span>Not Connected</span>
        </Badge>
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={handleConnect}
          disabled={isConnectPending}
        >
          <MaterialIcon name="power" size="sm" />
          <span>Connect Wallet</span>
        </Button>
      </div>
    );
  }

  if (viewState.status === "connected-unsupported") {
    return (
      <div
        className="flex flex-col gap-2"
        data-testid="wallet-status-unsupported"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="destructive" className="gap-1.5">
            <MaterialIcon name="warning" size="xs" />
            <span>{viewState.networkBadgeLabel}</span>
          </Badge>
          <Badge
            variant="outline"
            className="font-mono text-[12px] normal-case"
            title={viewState.checksummedAddress ?? undefined}
          >
            {viewState.shortAddress}
          </Badge>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isSwitchPending}
            onClick={() => switchChain({ chainId: ANVIL_CHAIN_ID })}
          >
            <MaterialIcon name="swap_horiz" size="sm" />
            <span>Switch to Anvil (31337)</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isSwitchPending}
            onClick={() => switchChain({ chainId: SEPOLIA_CHAIN_ID })}
          >
            <MaterialIcon name="swap_horiz" size="sm" />
            <span>Switch to Sepolia (11155111)</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => disconnect()}
          >
            <MaterialIcon name="logout" size="sm" />
            <span>Disconnect</span>
          </Button>
        </div>
        <Alert variant="destructive" className="py-2.5 px-3.5 text-[13px]">
          <AlertTitle>Unsupported Network</AlertTitle>
          <AlertDescription>
            Connect to Anvil Local (31337) or Ethereum Sepolia (11155111) to
            use VELES.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="wallet-status-connected"
    >
      <Badge variant="success" className="gap-1.5 normal-case">
        <MaterialIcon name="check_circle" size="xs" />
        <span>{viewState.networkBadgeLabel}</span>
      </Badge>
      <Badge
        variant="outline"
        className="font-mono text-[12px] normal-case"
        title={viewState.checksummedAddress ?? undefined}
      >
        <MaterialIcon name="account_balance_wallet" size="xs" className="mr-1" />
        <span>{viewState.shortAddress}</span>
      </Badge>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isSwitchPending}
        onClick={() =>
          switchChain({
            chainId: viewState.targetSwitchChainId as
              | typeof ANVIL_CHAIN_ID
              | typeof SEPOLIA_CHAIN_ID,
          })
        }
      >
        <MaterialIcon name="swap_horiz" size="sm" />
        <span>{viewState.targetSwitchLabel}</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => disconnect()}
      >
        <MaterialIcon name="logout" size="sm" />
        <span>Disconnect</span>
      </Button>
    </div>
  );
}
