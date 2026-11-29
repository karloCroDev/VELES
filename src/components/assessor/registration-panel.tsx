"use client";

import * as React from "react";
import Link from "next/link";
import { useAccount, usePublicClient, useReadContract, useWalletClient } from "wagmi";
import { Button, MaterialIcon } from "@/components/ui";
import { Callout, SectionCard } from "@/components/domain";
import type { IssuedAssessorCredential } from "@/lib/assessor-credential";
import { assessorRegistryAbi, getConfiguredAssessorRegistryAddress } from "@/lib/assessor-registry";
import { recordAssessorRegistrationAction } from "@/server/actions/assessors";
import { assessorBackupJson, assessorSecretStorageKey, parseAssessorBackup, registerArgs, registerTxStorageKey } from "./logic";
import { SecretBox, Stepper, TxLink, downloadTextFile, type StepItem } from "./ui";

function storedRegisterTx(address: string): string | null {
  try {
    return localStorage.getItem(registerTxStorageKey(address));
  } catch {
    return null;
  }
}

/** Stores (or with `null` clears) the sent `register` tx hash; storage may be unavailable. */
function rememberRegisterTx(address: string, hash: string | null) {
  try {
    if (hash) localStorage.setItem(registerTxStorageKey(address), hash);
    else localStorage.removeItem(registerTxStorageKey(address));
  } catch {
    // Without storage the "Ponovno spremi registraciju" button still covers this session.
  }
}

type RegistrationState = "ready" | "proving" | "submitting" | "registered";

/**
 * Side column of Figma "Procjenitelj – Registracija" (37:1239): approval stepper, the
 * "Generiraj dokaz i registriraj se" CTA and the browser-held assessorSecret.
 */
export function RegistrationPanel({
  credential,
  sentOn,
  validUntil,
}: {
  credential: IssuedAssessorCredential | null;
  sentOn: string;
  validUntil: string;
}) {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const registry = getConfiguredAssessorRegistryAddress();
  const { data: onChain } = useReadContract({
    address: registry ?? undefined,
    abi: assessorRegistryAbi,
    functionName: "getAssessor",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address && registry) },
  });
  const [state, setState] = React.useState<RegistrationState>("ready");
  const [txHash, setTxHash] = React.useState<`0x${string}` | null>(null);
  // Kept after a failed save so the mined registration can still be recorded.
  const [unsaved, setUnsaved] = React.useState<`0x${string}` | null>(null);
  const [secret, setSecret] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const importRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!address) return;
    try {
      setSecret(localStorage.getItem(assessorSecretStorageKey(address)));
    } catch {
      setSecret(null);
    }
  }, [address]);

  const registered = state === "registered" || onChain?.active === true;

  const saveRegistration = React.useCallback(async (hash: `0x${string}`) => {
    const saved = await recordAssessorRegistrationAction(hash);
    if (!saved.ok) {
      setUnsaved(hash);
      throw new Error(`Registracija je na lancu, ali spremanje nije uspjelo: ${saved.error}`);
    }
    if (address) rememberRegisterTx(address, null);
    setUnsaved(null);
    setError(null);
    setTxHash(hash);
    setState("registered");
  }, [address]);

  // A reload between sending `register` and the server recording it would otherwise leave the
  // Assessor active on chain but invisible to the Matcher: retry the stored hash once per load.
  React.useEffect(() => {
    if (!address) return;
    const stored = storedRegisterTx(address);
    if (stored) saveRegistration(stored as `0x${string}`).catch((err: Error) => setError(err.message));
  }, [address, saveRegistration]);

  const onImport = async (file: File) => {
    try {
      const backup = parseAssessorBackup(await file.text());
      if (!address) throw new Error("Spojite novčanik prije uvoza.");
      localStorage.setItem(assessorSecretStorageKey(address), backup.assessorSecret);
      setSecret(backup.assessorSecret);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const onRegister = async () => {
    if (!credential) return setError("Vjerodajnica još nije potpisana.");
    if (!secret) return setError("Tajna nije u ovom pregledniku. Uvezite JSON izvoz.");
    if (!address || !walletClient || !publicClient || !registry) {
      return setError("Spojite novčanik na podržanu mrežu.");
    }
    setError(null);
    try {
      setState("proving");
      const { assessorCommitment, proveAssessorCredential } = await import("@/lib/assessor-credential");
      if ((await assessorCommitment(secret)) !== credential.assessorCommitment) {
        throw new Error("Tajna ne odgovara vjerodajnici. Uvezite JSON izvoz s kojim ste poslali prijavu.");
      }
      const block = await publicClient.getBlock();
      const proof = await proveAssessorCredential({ ...credential, assessorSecret: secret }, address, Number(block.timestamp));

      setState("submitting");
      const hash = await walletClient.writeContract({
        address: registry,
        abi: assessorRegistryAbi,
        functionName: "register",
        args: [registerArgs(proof, credential, block.timestamp)],
        account: address,
        chain: walletClient.chain,
      });
      rememberRegisterTx(address, hash);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") {
        rememberRegisterTx(address, null);
        throw new Error("Transakcija register nije uspjela.");
      }
      await saveRegistration(hash);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState("ready");
    }
  };

  const proofState: StepItem["state"] = registered
    ? "done"
    : !credential
      ? "upcoming"
      : state === "ready" || state === "proving"
        ? "current"
        : "done";
  const chainState: StepItem["state"] = registered ? "done" : state === "submitting" ? "current" : "upcoming";

  const steps: StepItem[] = [
    { title: "Prijava poslana", description: `${sentOn} · dokumenti učitani`, state: "done" },
    {
      title: "Odobrio super admin",
      description: credential ? `Vjerodajnica potpisana · vrijedi do ${validUntil}` : "Čeka pregled dokumenata.",
      state: credential ? "done" : "current",
    },
    {
      title: "Generiraj ZK dokaz",
      description: state === "proving" ? "Računam dokaz u pregledniku…" : "Računa se u pregledniku, oko 5 sekundi.",
      state: proofState,
    },
    {
      title: "Registracija na lancu",
      description:
        state === "submitting"
          ? "Potpišite transakciju register u novčaniku…"
          : "Transakcija register na AssessorRegistry.",
      state: chainState,
    },
  ];

  const busy = state === "proving" || state === "submitting";

  return (
    <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[400px]">
      <SectionCard title="Status registracije">
        <Stepper steps={steps} />
        <div aria-live="polite" className="w-full empty:hidden">
          {registered ? (
            <Callout tone="success" title="Registrirani ste na lancu">
              Ušli ste u pool procjenitelja. {txHash ? <TxLink hash={txHash} /> : null}
            </Callout>
          ) : null}
          {error ? (
            <p role="alert" className="flex items-start gap-1 type-caption-sm text-accent-red">
              <MaterialIcon name="error" size="sm" className="mt-0.5" />
              {error}
            </p>
          ) : null}
        </div>
        {unsaved ? (
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => saveRegistration(unsaved).catch((err: Error) => setError(err.message))}
          >
            Ponovno spremi registraciju
          </Button>
        ) : null}
        {registered ? (
          <Button asChild className="w-full">
            <Link href="/assessor/offers">Pogledaj ponuđene poslove</Link>
          </Button>
        ) : (
          <Button className="w-full" onClick={onRegister} disabled={busy || !credential}>
            {state === "proving"
              ? "Generiram dokaz…"
              : state === "submitting"
                ? "Čekam potvrdu transakcije…"
                : "Generiraj dokaz i registriraj se"}
          </Button>
        )}
      </SectionCard>

      <SectionCard
        title="Tajna procjenitelja"
        description="Čuva se samo u ovom pregledniku. Bez nje ne možete ponovno generirati dokaz."
      >
        <SecretBox>
          {secret ? `assessorSecret · ${secret.slice(0, 6)}…••••` : "assessorSecret · nije u ovom pregledniku"}
        </SecretBox>
        <div className="flex w-full gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            disabled={!secret}
            onClick={() =>
              secret && downloadTextFile("assessor-credential.json", assessorBackupJson(secret, credential), "application/json")
            }
          >
            Izvezi kao JSON
          </Button>
          <Button variant="secondary" className="flex-1" onClick={() => importRef.current?.click()}>
            Uvezi JSON
          </Button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-label="Uvezi JSON izvoz tajne"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImport(file);
              e.target.value = "";
            }}
          />
        </div>
      </SectionCard>
    </aside>
  );
}
