"use client";

import * as React from "react";
import {
  useAccount,
  useChainId,
  usePublicClient,
  useWalletClient,
} from "wagmi";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  InlineCode,
  MaterialIcon,
} from "@/components/ui";
import {
  MEURC_DECIMALS,
  MEURC_SYMBOL,
  claimOnChainMeurcFaucet,
  formatMeurcDisplay,
  getConfiguredMockEurcAddress,
  readOnChainMeurcBalance,
} from "@/lib/meurc";
import { getChainMetadata, isSupportedChainId } from "@/lib/web3-config";
import { getSessionAction } from "@/server/actions/auth";
import { SIWE_SESSION_CHANGED_EVENT } from "@/components/siwe-auth-panel";

export interface MeurcFaucetCardProps {
  isSiweAuthenticated?: boolean;
  authenticatedAddress?: string | null;
  meurcAddress?: `0x${string}`;
}

export function canClaimMeurcFaucet(params: {
  isConnected: boolean;
  connectedAddress?: string | null;
  chainId?: number | null;
  isSiweAuthenticated: boolean;
  authenticatedAddress?: string | null;
  /** Whether a MockEURC address is configured for `chainId` (defaults to true). */
  hasContractAddress?: boolean;
}): {
  allowed: boolean;
  reason:
    | "ready"
    | "wallet_disconnected"
    | "unsupported_chain"
    | "contract_not_configured"
    | "siwe_required"
    | "address_mismatch";
} {
  const {
    isConnected,
    connectedAddress,
    chainId,
    isSiweAuthenticated,
    authenticatedAddress,
    hasContractAddress = true,
  } = params;

  if (!isConnected || !connectedAddress) {
    return { allowed: false, reason: "wallet_disconnected" };
  }

  if (!isSupportedChainId(chainId)) {
    return { allowed: false, reason: "unsupported_chain" };
  }

  if (!hasContractAddress) {
    return { allowed: false, reason: "contract_not_configured" };
  }

  if (!isSiweAuthenticated || !authenticatedAddress) {
    return { allowed: false, reason: "siwe_required" };
  }

  if (connectedAddress.toLowerCase() !== authenticatedAddress.toLowerCase()) {
    return { allowed: false, reason: "address_mismatch" };
  }

  return { allowed: true, reason: "ready" };
}

export function MeurcFaucetCard({
  isSiweAuthenticated: isSiweAuthenticatedProp,
  authenticatedAddress: authenticatedAddressProp,
  meurcAddress: meurcAddressProp,
}: MeurcFaucetCardProps = {}) {
  const { address, isConnected, status, chainId: accountChainId } = useAccount();
  const fallbackChainId = useChainId();
  const activeChainId = isConnected ? accountChainId : fallbackChainId;
  const publicClient = usePublicClient({
    chainId: isSupportedChainId(activeChainId) ? activeChainId : undefined,
  });
  const { data: walletClient } = useWalletClient();

  const resolvedMeurcAddress = React.useMemo(
    () => meurcAddressProp ?? getConfiguredMockEurcAddress(activeChainId),
    [meurcAddressProp, activeChainId]
  );

  const [fetchedSessionAddress, setFetchedSessionAddress] = React.useState<
    string | null
  >(null);
  const [fetchedSessionAuthenticated, setFetchedSessionAuthenticated] =
    React.useState<boolean>(false);
  const [isCheckingSession, setIsCheckingSession] =
    React.useState<boolean>(false);

  const [balance, setBalance] = React.useState<bigint | null>(null);
  const [isLoadingBalance, setIsLoadingBalance] =
    React.useState<boolean>(false);
  const [isClaiming, setIsClaiming] = React.useState<boolean>(false);
  const [lastTxHash, setLastTxHash] = React.useState<`0x${string}` | null>(
    null
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const refreshSiweSession = React.useCallback(async () => {
    if (
      typeof isSiweAuthenticatedProp === "boolean" &&
      authenticatedAddressProp !== undefined
    ) {
      return;
    }

    setIsCheckingSession(true);
    try {
      const result = await getSessionAction();
      const sessionAddr = result.session?.address ?? null;
      const isAuthed = Boolean(result.authenticated && sessionAddr);

      setFetchedSessionAuthenticated(isAuthed);
      setFetchedSessionAddress(sessionAddr);
    } catch {
      setFetchedSessionAuthenticated(false);
      setFetchedSessionAddress(null);
    } finally {
      setIsCheckingSession(false);
    }
  }, [authenticatedAddressProp, isSiweAuthenticatedProp]);

  React.useEffect(() => {
    if (status === "reconnecting" || status === "connecting") {
      return;
    }
    void refreshSiweSession();
  }, [refreshSiweSession, address, activeChainId, isConnected, status]);

  React.useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const handleSessionChange = () => {
      void refreshSiweSession();
    };
    window.addEventListener(SIWE_SESSION_CHANGED_EVENT, handleSessionChange);
    return () => {
      window.removeEventListener(
        SIWE_SESSION_CHANGED_EVENT,
        handleSessionChange
      );
    };
  }, [refreshSiweSession]);

  const effectiveAuthenticatedAddress =
    authenticatedAddressProp !== undefined
      ? authenticatedAddressProp
      : fetchedSessionAddress;

  const effectiveIsSiweAuthenticated =
    typeof isSiweAuthenticatedProp === "boolean"
      ? isSiweAuthenticatedProp
      : fetchedSessionAuthenticated;

  const refreshBalance = React.useCallback(async () => {
    if (!publicClient || !address || !isConnected || !resolvedMeurcAddress) {
      setBalance(null);
      return;
    }

    setIsLoadingBalance(true);
    try {
      const currentBalance = await readOnChainMeurcBalance({
        publicClient,
        meurcAddress: resolvedMeurcAddress,
        account: address,
      });
      setBalance(currentBalance);
    } catch {
      setBalance(null);
    } finally {
      setIsLoadingBalance(false);
    }
  }, [address, isConnected, publicClient, resolvedMeurcAddress]);

  React.useEffect(() => {
    void refreshBalance();
  }, [refreshBalance, activeChainId]);

  const gate = canClaimMeurcFaucet({
    hasContractAddress: resolvedMeurcAddress !== null,
    isConnected,
    connectedAddress: address ?? null,
    chainId: activeChainId,
    isSiweAuthenticated: effectiveIsSiweAuthenticated,
    authenticatedAddress: effectiveAuthenticatedAddress,
  });

  const handleClaimFaucet = async () => {
    if (
      !gate.allowed ||
      !walletClient ||
      !publicClient ||
      !address ||
      !resolvedMeurcAddress
    ) {
      return;
    }

    setIsClaiming(true);
    setErrorMessage(null);
    setLastTxHash(null);

    try {
      const result = await claimOnChainMeurcFaucet({
        walletClient,
        publicClient,
        meurcAddress: resolvedMeurcAddress,
        account: address,
      });
      setLastTxHash(result.txHash);
      setBalance(result.newBalance);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to claim mEURC from the on-chain Faucet.";
      setErrorMessage(message);
    } finally {
      setIsClaiming(false);
    }
  };

  const formattedBalance =
    balance !== null ? formatMeurcDisplay(balance) : `0.00 ${MEURC_SYMBOL}`;

  const chainMeta = getChainMetadata(activeChainId);
  const networkLabel = activeChainId
    ? `${chainMeta.name} (${activeChainId})`
    : "Disconnected";

  return (
    <Card variant="product" className="flex flex-col justify-between">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MaterialIcon
              name="payments"
              size="md"
              className="text-ink"
            />
            <CardTitle>mEURC Test Faucet</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline">
              {MEURC_SYMBOL} · {MEURC_DECIMALS} Decimals
            </Badge>
            <Badge variant={gate.allowed ? "success" : "secondary"}>
              {gate.allowed ? "SIWE Verified" : "SIWE Gated"}
            </Badge>
          </div>
        </div>
        <CardDescription>
          Mint <strong>1,000.00 mEURC</strong> (6-decimal mock Euro stablecoin)
          with zero cooldown so a <strong>Client</strong> can lock escrowed
          funds when posting a <strong>Job</strong> and release payout upon{" "}
          <strong>Assessment Report</strong> completion.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="rounded-[6px] border border-hairline bg-surface-soft p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[12px] font-bold uppercase tracking-wide text-body">
                Live On-Chain mEURC Balance
              </p>
              <p
                className="mt-1 font-mono text-[24px] font-bold leading-tight text-ink"
                data-testid="meurc-balance-display"
              >
                {isLoadingBalance && balance === null
                  ? "Loading..."
                  : formattedBalance}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refreshBalance()}
              disabled={!isConnected || isLoadingBalance || isClaiming}
            >
              <MaterialIcon name="refresh" size="sm" />
              Refresh Balance
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-hairline-soft pt-3 text-[13px] text-body">
            <span>
              Contract:{" "}
              <InlineCode>{resolvedMeurcAddress ?? "not configured"}</InlineCode>
            </span>
            <span>
              Network: <InlineCode>{networkLabel}</InlineCode>
            </span>
          </div>
        </div>

        {!gate.allowed && (
          <Alert variant="blue">
            <AlertTitle>SIWE Authentication Required:</AlertTitle>
            <AlertDescription>
              {gate.reason === "wallet_disconnected" &&
                "Connect your wallet on Anvil (31337) or Sepolia (11155111) and complete Sign-In with Ethereum (SIWE) before claiming mEURC."}
              {gate.reason === "contract_not_configured" &&
                "No MockEURC contract address is configured for this network. Set NEXT_PUBLIC_MOCK_EURC_ADDRESS_SEPOLIA (or _ANVIL) or switch networks."}
              {gate.reason === "unsupported_chain" &&
                "Switch your wallet network to Foundry Anvil (31337) or Ethereum Sepolia (11155111) to interact with the mEURC contract."}
              {gate.reason === "siwe_required" &&
                (isCheckingSession
                  ? "Verifying active SIWE session..."
                  : "Sign in with Ethereum (SIWE) using your connected wallet to unlock the 1,000 mEURC faucet.")}
              {gate.reason === "address_mismatch" &&
                "Your active SIWE session belongs to a different wallet address. Please re-authenticate with the currently connected wallet."}
            </AlertDescription>
          </Alert>
        )}

        {lastTxHash && (
          <Alert variant="green">
            <AlertTitle>1,000.00 mEURC Minted:</AlertTitle>
            <AlertDescription>
              Receipt confirmed on-chain. Tx:{" "}
              <InlineCode>{lastTxHash}</InlineCode>
            </AlertDescription>
          </Alert>
        )}

        {errorMessage && (
          <Alert variant="red">
            <AlertTitle>Faucet Transaction Error:</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="primary"
          onClick={() => void handleClaimFaucet()}
          disabled={!gate.allowed || isClaiming || !walletClient}
          data-testid="claim-meurc-faucet-button"
        >
          <MaterialIcon name="bolt" size="sm" />
          {isClaiming
            ? "Confirming 1,000 mEURC Mint..."
            : "Claim 1,000 mEURC from Faucet"}
        </Button>

        <span className="font-mono text-[12px] text-body">
          1,000,000,000 base units / claim · no cooldown
        </span>
      </CardFooter>
    </Card>
  );
}
