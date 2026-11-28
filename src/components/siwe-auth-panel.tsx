"use client";

import * as React from "react";
import { useAccount, useChainId, useSignMessage } from "wagmi";
import {
  type AuthenticatedSession,
  createSiweNonceAction,
  getSessionAction,
  logoutAction,
  syncWalletAddressAction,
  verifySiweAction,
} from "@/server/actions/auth";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardDescription,
  CardTitle,
  InlineCode,
  MaterialIcon,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  buildSiweMessageParams,
  isSupportedChainId,
} from "@/lib/web3-config";

export const SIWE_SESSION_CHANGED_EVENT = "veles:siwe-session-changed";

export interface SiweAuthPanelProps {
  className?: string;
  onSessionChange?: (session: AuthenticatedSession | null) => void;
}

export function SiweAuthPanel({
  className,
  onSessionChange,
}: SiweAuthPanelProps) {
  const { address, isConnected, status, chainId: accountChainId } = useAccount();
  const fallbackChainId = useChainId();
  const activeChainId = isConnected ? accountChainId : fallbackChainId;
  const { signMessageAsync } = useSignMessage();

  const [session, setSession] = React.useState<AuthenticatedSession | null>(
    null
  );
  const [isSyncing, setIsSyncing] = React.useState<boolean>(true);
  const [isPending, setIsPending] = React.useState<boolean>(false);
  const [statusNotice, setStatusNotice] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const publishSessionUpdate = React.useCallback(
    (nextSession: AuthenticatedSession | null) => {
      setSession(nextSession);
      onSessionChange?.(nextSession);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(SIWE_SESSION_CHANGED_EVENT, {
            detail: {
              authenticated: nextSession !== null,
              session: nextSession,
            },
          })
        );
      }
    },
    [onSessionChange]
  );

  /**
   * Last wallet address this mount saw connected. With wagmi `ssr: true` the first render reports
   * "disconnected" before reconnect starts, so a disconnect only counts as a real wallet disconnect
   * (and invalidates the session) after a connected state was observed.
   */
  const lastConnectedAddressRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (status === "reconnecting" || status === "connecting") {
      return;
    }

    let cancelled = false;
    const activeAddress =
      status === "connected" && isConnected && address ? address : null;
    const wasConnected = lastConnectedAddressRef.current !== null;
    lastConnectedAddressRef.current = activeAddress;

    async function syncSession() {
      setIsSyncing(true);
      try {
        const res =
          activeAddress === null && !wasConnected
            ? { ...(await getSessionAction()), invalidated: false }
            : await syncWalletAddressAction({ activeAddress });
        if (cancelled) {
          return;
        }
        publishSessionUpdate(res.session);
        if (res.invalidated) {
          setStatusNotice(
            "Previous SIWE session was automatically closed because the wallet disconnected or switched address."
          );
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : "Failed to synchronize SIWE session with active wallet."
          );
        }
      } finally {
        if (!cancelled) {
          setIsSyncing(false);
        }
      }
    }

    void syncSession();

    return () => {
      cancelled = true;
    };
  }, [address, isConnected, status, publishSessionUpdate]);

  async function handleSignIn() {
    if (!isConnected || !address) {
      setErrorMessage("Connect your Ethereum wallet before signing in.");
      return;
    }

    if (!isSupportedChainId(activeChainId)) {
      setErrorMessage(
        "Switch your wallet network to Foundry Anvil (31337) or Ethereum Sepolia (11155111) before signing in."
      );
      return;
    }

    setIsPending(true);
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const { nonce } = await createSiweNonceAction();
      const domain =
        typeof window !== "undefined" && window.location.host
          ? window.location.host
          : "localhost:3000";
      const uri =
        typeof window !== "undefined" && window.location.origin
          ? window.location.origin
          : "http://localhost:3000";

      const { message: preparedMessage } = buildSiweMessageParams({
        address,
        chainId: activeChainId,
        nonce,
        domain,
        uri,
      });

      const signature = await signMessageAsync({ message: preparedMessage });
      const verified = await verifySiweAction({
        message: preparedMessage,
        signature,
      });

      publishSessionUpdate(verified.session);
      setStatusNotice("Cryptographic SIWE session verified and stored.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "SIWE signature verification failed."
      );
    } finally {
      setIsPending(false);
    }
  }

  async function handleSignOut() {
    setIsPending(true);
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      await logoutAction();
      publishSessionUpdate(null);
      setStatusNotice("Signed out and cleared PostgreSQL Session record.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to sign out."
      );
    } finally {
      setIsPending(false);
    }
  }

  const isAuthenticated = session !== null;

  return (
    <Card variant="product" className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <MaterialIcon
              name={isAuthenticated ? "verified_user" : "passkey"}
              size="md"
              className={
                isAuthenticated ? "text-accent-green" : "text-link-blue"
              }
            />
            <CardTitle>SIWE Session Authentication</CardTitle>
          </div>
          <CardDescription className="mt-1">
            Role-neutral EIP-4361 Sign-In with Ethereum for{" "}
            <strong className="font-semibold text-ink">Client</strong>,{" "}
            <strong className="font-semibold text-ink">Assessor</strong>, and{" "}
            <strong className="font-semibold text-ink">Super Admin</strong>{" "}
            workflows.
          </CardDescription>
        </div>

        {isAuthenticated ? (
          <Badge variant="success" className="gap-1.5">
            <MaterialIcon name="lock" size="xs" />
            Verified SIWE Session
          </Badge>
        ) : isConnected ? (
          <Badge variant="default" className="gap-1.5">
            <MaterialIcon name="draw" size="xs" />
            Awaiting SIWE Signature
          </Badge>
        ) : (
          <Badge variant="secondary" className="gap-1.5">
            <MaterialIcon name="account_balance_wallet" size="xs" />
            Connect Wallet First
          </Badge>
        )}
      </div>

      {isAuthenticated && session ? (
        <div className="rounded-[6px] border border-hairline bg-surface-doc p-4 text-[14px]">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-body">
                Authenticated Wallet
              </span>
              <InlineCode>{session.address}</InlineCode>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-body">Session ID</span>
              <InlineCode>{session.id}</InlineCode>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-body">Expires At</span>
              <span className="font-mono text-[13px] text-ink">
                {new Date(session.expiresAt).toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-[6px] border border-hairline bg-surface-doc p-4 text-[14px] text-body">
          {isConnected && address ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>Connected wallet ready for EIP-4361 challenge:</span>
              <InlineCode>{address}</InlineCode>
            </div>
          ) : (
            <span>
              Connect an Ethereum wallet on Foundry Anvil (31337) or Sepolia
              (11155111) to request a cryptographic SIWE nonce.
            </span>
          )}
        </div>
      )}

      {statusNotice && (
        <Alert variant="green">
          <AlertTitle>Session Status:</AlertTitle>
          <AlertDescription>{statusNotice}</AlertDescription>
        </Alert>
      )}

      {errorMessage && (
        <Alert variant="red">
          <AlertTitle>Authentication Error:</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="font-mono text-[12px] text-ash">
          Cookie: veles_session (HttpOnly · HMAC-SHA256)
        </span>

        <div className="flex items-center gap-2.5">
          {isAuthenticated ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleSignOut}
              disabled={isPending || isSyncing}
            >
              <MaterialIcon name="logout" size="sm" />
              {isPending ? "Signing Out..." : "Sign Out"}
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              onClick={handleSignIn}
              disabled={!isConnected || !address || isPending || isSyncing}
            >
              <MaterialIcon name="fingerprint" size="sm" />
              {isPending
                ? "Verifying Signature..."
                : "Sign In with Ethereum (SIWE)"}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
