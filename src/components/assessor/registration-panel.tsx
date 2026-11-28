"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { Callout, SectionCard } from "@/components/domain";
import { ASSESSOR_PROFILE } from "./data";
import { SecretBox, Stepper, TxLink, downloadTextFile, type StepItem } from "./ui";

type RegistrationState = "ready" | "proving" | "submitting" | "registered";

/**
 * Side column of Figma "Procjenitelj – Registracija" (37:1239): approval stepper, the
 * "Generiraj dokaz i registriraj se" CTA and the browser-held assessorSecret.
 */
export function RegistrationPanel() {
  const [state, setState] = React.useState<RegistrationState>("ready");
  const [txHash, setTxHash] = React.useState<string | null>(null);

  const onRegister = async () => {
    setState("proving");
    // TODO: on-chain — generate the Groth16 proof in the browser with snarkjs
    // (public/circuits/*.wasm + *.zkey) from the Issuer-signed Credential and assessorSecret.
    await new Promise((r) => setTimeout(r, 1500));
    setState("submitting");
    // TODO: on-chain — send AssessorRegistry.registerAssessor(proof, nullifier) via wagmi and
    // verify the receipt with a Server Action (viem) before marking the Assessor as registered.
    await new Promise((r) => setTimeout(r, 1500));
    setTxHash("0x4d7e…b21a");
    setState("registered");
  };

  const proofState: StepItem["state"] =
    state === "ready" || state === "proving" ? "current" : "done";
  const chainState: StepItem["state"] =
    state === "registered" ? "done" : state === "submitting" ? "current" : "upcoming";

  const steps: StepItem[] = [
    { title: "Prijava poslana", description: `${ASSESSOR_PROFILE.applicationSentOn} · dokumenti učitani`, state: "done" },
    {
      title: "Odobrio super admin",
      description: `Certifikat potpisan · vrijedi do ${ASSESSOR_PROFILE.credentialValidUntil}`,
      state: "done",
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
          ? "Potpišite transakciju registerAssessor u novčaniku…"
          : "Transakcija registerAssessor na Sepoliji.",
      state: chainState,
    },
  ];

  const busy = state === "proving" || state === "submitting";

  return (
    <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[400px]">
      <SectionCard title="Status registracije">
        <Stepper steps={steps} />
        <div aria-live="polite" className="w-full empty:hidden">
          {state === "registered" ? (
            <Callout tone="success" title="Registrirani ste na lancu">
              Ušli ste u pool procjenitelja. {txHash ? <TxLink hash={txHash} /> : null}
            </Callout>
          ) : null}
        </div>
        {state === "registered" ? (
          <Button asChild className="w-full">
            <Link href="/assessor/offers">Pogledaj ponuđene poslove</Link>
          </Button>
        ) : (
          <Button className="w-full" onClick={onRegister} disabled={busy}>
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
        <SecretBox>{ASSESSOR_PROFILE.secretPreview}</SecretBox>
        <Button
          variant="secondary"
          className="w-full"
          onClick={() =>
            // TODO: on-chain — export the real assessorSecret from browser storage.
            downloadTextFile(
              "assessor-secret.json",
              JSON.stringify({ assessorSecret: "0x1b9e…", note: "Demo izvoz" }, null, 2),
              "application/json"
            )
          }
        >
          Izvezi kao JSON
        </Button>
      </SectionCard>
    </aside>
  );
}
