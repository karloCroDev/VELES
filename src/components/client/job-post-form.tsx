"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { formatUnits } from "viem";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAccount, usePublicClient, useReadContract, useWalletClient } from "wagmi";
import { Button, MaterialIcon } from "@/components/ui";
import { Callout, CategoryTile, SectionCard } from "@/components/domain";
import { cn } from "@/lib/utils";
import { getConfiguredJobMarketAddress, jobMarketAbi } from "@/lib/job-market";
import { MEURC_DECIMALS, getConfiguredMockEurcAddress, mockEurcAbi } from "@/lib/meurc";
import { recordPostedJobAction } from "@/server/actions/jobs";
import { claimOwnershipCredentialsAction } from "@/server/actions/registry";
import {
  formatMeurc,
  PLATFORM_FEE_BPS,
  splitEscrow,
  type OwnershipCredential,
  type StepState,
} from "./data";
import {
  PUBLIC_SUMMARY_MAX,
  clientJobPostSchema,
  validateDamagePhotos,
  type ClientJobPostValues,
} from "./schema";
import { DetailRow, Divider, FieldShell, Stepper, TrailingIcon, WaveIndicator, fieldControlClass } from "./parts";

const FORM_ID = "client-job-post-form";

/** 0 = idle, 1..4 = proof flow step in progress, 5 = finished (demo). */
type FlowStage = 0 | 1 | 2 | 3 | 4 | 5;

const FLOW_STEPS = [
  { title: "Certifikat učitan", description: "Potpis Registra je valjan, rok do {validUntil}." },
  {
    title: "Generiraj ZK dokaz vlasništva",
    description: "Opis i slike šifriraju se i spremaju na IPFS, dokaz se računa u pregledniku.",
  },
  { title: "Odobri {amount}", description: "Transakcija approve za ugovor JobMarket." },
  { title: "Objavi posao", description: "Transakcija postJob zaključava iznos u escrow." },
] as const;

type JobRecord = Parameters<typeof recordPostedJobAction>[0];

export function ClientJobPostForm({ credentials }: { credentials: OwnershipCredential[] }) {
  const [photos, setPhotos] = React.useState<File[]>([]);
  const [photoError, setPhotoError] = React.useState<string | null>(null);
  const [stage, setStage] = React.useState<FlowStage>(0);
  const [flowError, setFlowError] = React.useState<string | null>(null);
  const [postedJobId, setPostedJobId] = React.useState<number | null>(null);
  // Kept after a failed save so the description key is not lost once the Job is on chain.
  const [unsaved, setUnsaved] = React.useState<JobRecord | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const { address, chainId } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const jobMarket = getConfiguredJobMarketAddress();
  const meurcAddress = getConfiguredMockEurcAddress(chainId ?? 0);
  const { data: balanceRaw } = useReadContract({
    address: meurcAddress ?? undefined,
    abi: mockEurcAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address && meurcAddress) },
  });
  const balance = balanceRaw === undefined ? null : Number(formatUnits(balanceRaw, MEURC_DECIMALS));

  const hasSignedCredential = credentials.some((c) => c.data);
  React.useEffect(() => {
    // Rendering must not write; mark the Credentials claimed once they reached the browser.
    if (hasSignedCredential) void claimOwnershipCredentialsAction();
  }, [hasSignedCredential]);

  const form = useForm<ClientJobPostValues>({
    resolver: zodResolver(clientJobPostSchema),
    mode: "onTouched",
    defaultValues: {
      credentialId: credentials[0]?.id ?? "",
      publicSummary: "",
      location: "",
      detailedDescription: "",
    },
  });
  const { register, handleSubmit, watch, formState } = form;
  const { errors } = formState;

  const credentialId = watch("credentialId");
  const summaryLength = watch("publicSummary")?.length ?? 0;
  const credential = credentials.find((c) => c.id === credentialId);
  const price = credential?.assessmentPriceMeurc ?? 0;
  const { data: feeBpsRaw } = useReadContract({
    address: jobMarket ?? undefined,
    abi: jobMarketAbi,
    functionName: "feeBps",
    query: { enabled: !!jobMarket },
  });
  // The on-chain fee is authoritative; the default only covers the first render.
  const { assessor, fee } = splitEscrow(price, feeBpsRaw === undefined ? PLATFORM_FEE_BPS : Number(feeBpsRaw));
  const insufficient = balance !== null && price > balance;
  const busy = stage > 0 && stage < 5;

  const saveJob = async (record: JobRecord) => {
    const saved = await recordPostedJobAction(record);
    if (!saved.ok) {
      setUnsaved(record);
      throw new Error(`Posao je na lancu, ali spremanje ključa nije uspjelo: ${saved.error}`);
    }
    setUnsaved(null);
    setFlowError(null);
    setPostedJobId(saved.job.onChainJobId);
    setStage(5);
  };

  const postJob = async (values: ClientJobPostValues) => {
    const signed = credential?.data;
    if (!signed) return setFlowError("Odabrani certifikat nema potpis Registra.");
    if (!address || !walletClient || !publicClient || !jobMarket || !meurcAddress) {
      return setFlowError("Spojite novčanik na podržanu mrežu.");
    }
    setFlowError(null);
    try {
      setStage(2);
      const { encryptJobPayload, fileToPhoto } = await import("@/lib/job-encryption");
      const encrypted = await encryptJobPayload({
        description: values.detailedDescription,
        photos: await Promise.all(photos.map(fileToPhoto)),
      });
      const upload = await fetch("/api/ipfs", { method: "POST", body: encrypted.ciphertext });
      if (!upload.ok) {
        throw new Error(upload.status === 401 ? "Prijavite se (SIWE) prije objave." : "Spremanje na IPFS nije uspjelo.");
      }
      const { cid } = (await upload.json()) as { cid: string };
      const { proveOwnership } = await import("@/lib/ownership-credential");
      const block = await publicClient.getBlock();
      const proof = await proveOwnership(signed, address, Number(block.timestamp));

      setStage(3);
      const escrow = await publicClient.readContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "categoryPrice",
        args: [signed.category],
      });
      const approveHash = await walletClient.writeContract({
        address: meurcAddress,
        abi: mockEurcAbi,
        functionName: "approve",
        args: [jobMarket, escrow],
        account: address,
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash: approveHash });

      setStage(4);
      const txHash = await walletClient.writeContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "postJob",
        args: [
          signed.category,
          BigInt(proof.vehicleCommitment),
          encrypted.descriptionHash,
          cid,
          values.publicSummary,
          { timestamp: block.timestamp, ...proof.calldata },
        ],
        account: address,
        chain: walletClient.chain,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      if (receipt.status !== "success") throw new Error("Transakcija postJob nije uspjela.");
      await saveJob({ txHash, location: values.location, descriptionKey: encrypted.key });
    } catch (err) {
      setFlowError(err instanceof Error ? err.message : String(err));
      setStage(0);
    }
  };

  const stepState = (i: number): StepState => {
    const stepNo = i + 1;
    if (stepNo === 1) return credential ? "done" : "current";
    const current = stage === 0 ? 2 : stage;
    if (stage === 5 || stepNo < current) return "done";
    return stepNo === current ? "current" : "upcoming";
  };

  const steps = FLOW_STEPS.map((step, i) => ({
    title: step.title.replace("{amount}", formatMeurc(price)),
    description: step.description.replace("{validUntil}", credential?.validUntil ?? "—"),
    state: stepState(i),
  }));

  const onPhotosSelected = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    const error = validateDamagePhotos(files);
    setPhotoError(error);
    if (!error) setPhotos((prev) => [...prev, ...files].slice(0, 10));
  };

  const onSubmit = handleSubmit((values) => {
    if (photoError || insufficient) return;
    void postJob(values);
  });

  const summaryId = "job-public-summary";
  const locationId = "job-location";
  const descriptionId = "job-detailed-description";
  const credentialFieldId = "job-credential";

  return (
    <div className="flex w-full flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
      <form id={FORM_ID} noValidate onSubmit={onSubmit} className="flex min-w-0 flex-1 flex-col gap-4">
        <SectionCard title="1. Vozilo" description="Odaberite certifikat koji vam je izdao Registar.">
          <FieldShell
            id={credentialFieldId}
            label="Certifikat vlasništva"
            error={errors.credentialId?.message}
            helper={
              credentials.length === 0 ? (
                <>
                  Nemate valjan certifikat.{" "}
                  <Link href="/client/credentials" className="text-link-teal underline">
                    Zatražite ga od Registra
                  </Link>
                  .
                </>
              ) : undefined
            }
          >
            <div className="relative w-full">
              <select
                id={credentialFieldId}
                aria-invalid={Boolean(errors.credentialId)}
                aria-describedby={errors.credentialId ? `${credentialFieldId}-error` : undefined}
                disabled={busy}
                className={fieldControlClass(
                  Boolean(errors.credentialId),
                  "h-9 cursor-pointer appearance-none truncate px-3 pr-9 type-body-md"
                )}
                {...register("credentialId")}
              >
                {credentials.length === 0 ? <option value="">Nema valjanih certifikata</option> : null}
                {credentials.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.selectLabel}
                  </option>
                ))}
              </select>
              <TrailingIcon name="keyboard_arrow_down" error={Boolean(errors.credentialId)} />
            </div>
          </FieldShell>
          <Callout tone="purple" icon="verified_user" title="VIN ostaje kod vas">
            Registracija i VIN ne napuštaju vaš preglednik. Na lanac ide samo vehicleCommitment i dokaz da ste vlasnik.
          </Callout>
        </SectionCard>

        <SectionCard
          title="2. Opis štete"
          description="Javni sažetak vide svi procjenitelji. Detaljan opis i slike vidi samo procjenitelj kojem se posao dodijeli."
        >
          <FieldShell
            id={summaryId}
            label="Javni sažetak"
            error={errors.publicSummary?.message}
            helper={`Najviše ${PUBLIC_SUMMARY_MAX} znakova · ${summaryLength}/${PUBLIC_SUMMARY_MAX}`}
          >
            <div className="relative w-full">
              <input
                id={summaryId}
                type="text"
                maxLength={PUBLIC_SUMMARY_MAX + 20}
                placeholder="Sudar na raskrižju, prednji dio"
                aria-invalid={Boolean(errors.publicSummary)}
                aria-describedby={errors.publicSummary ? `${summaryId}-error` : `${summaryId}-helper`}
                disabled={busy}
                className={fieldControlClass(Boolean(errors.publicSummary), "h-9 px-3 pr-9 type-body-md")}
                {...register("publicSummary")}
              />
              <TrailingIcon error={Boolean(errors.publicSummary)} />
            </div>
          </FieldShell>

          <FieldShell
            id={locationId}
            label="Lokacija vozila"
            error={errors.location?.message}
            helper="Ne zapisuje se na lanac. Koristi se samo za izračun udaljenosti do procjenitelja."
          >
            <div className="relative w-full">
              <input
                id={locationId}
                type="text"
                autoComplete="street-address"
                placeholder="Ilica 242, Zagreb"
                aria-invalid={Boolean(errors.location)}
                aria-describedby={errors.location ? `${locationId}-error` : `${locationId}-helper`}
                disabled={busy}
                className={fieldControlClass(Boolean(errors.location), "h-9 px-3 pr-9 type-body-md")}
                {...register("location")}
              />
              <TrailingIcon name="location_on" error={Boolean(errors.location)} />
            </div>
          </FieldShell>

          <FieldShell id={descriptionId} label="Detaljan opis" error={errors.detailedDescription?.message}>
            <textarea
              id={descriptionId}
              rows={3}
              placeholder="Udarac u prednji lijevi dio pri skretanju. Oštećeni su branik, lijevi far i maska hladnjaka. Vozilo je u voznom stanju."
              aria-invalid={Boolean(errors.detailedDescription)}
              aria-describedby={errors.detailedDescription ? `${descriptionId}-error` : undefined}
              disabled={busy}
              className={fieldControlClass(Boolean(errors.detailedDescription), "min-h-24 px-3 py-2 type-body-sm")}
              {...register("detailedDescription")}
            />
          </FieldShell>

          <div className="flex w-full flex-col gap-1">
            <p id="job-photos-label" className="type-body-xs text-ink">
              Slike oštećenja
            </p>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                onPhotosSelected(e.dataTransfer.files);
              }}
              className={cn(
                "flex w-full flex-col items-center gap-1 rounded-md border border-dashed bg-surface-doc p-6 text-center",
                photoError ? "border-2 border-solid border-accent-red" : "border-hairline"
              )}
            >
              <MaterialIcon name="upload" size="sm" className="text-ink" />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                aria-describedby="job-photos-label"
                className="cursor-pointer rounded-sm type-body-xs text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]"
              >
                Povucite slike ovdje ili odaberite datoteke
              </button>
              <p className="type-caption-sm text-mute">
                JPG ili PNG do 10 MB. Šifriraju se u pregledniku prije slanja na IPFS.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png"
                multiple
                hidden
                onChange={(e) => {
                  onPhotosSelected(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
            {photoError ? (
              <p role="alert" className="flex items-start gap-1 type-caption-sm text-accent-red">
                <MaterialIcon name="error" size="sm" className="mt-0.5" />
                <span>{photoError}</span>
              </p>
            ) : null}
            {photos.length > 0 ? (
              <ul className="mt-1 flex w-full flex-wrap gap-2" aria-label="Odabrane slike">
                {photos.map((file, i) => (
                  <li key={`${file.name}-${i}`} className="relative">
                    <div
                      title={file.name}
                      className="flex h-[66px] w-[88px] items-center justify-center rounded-sm border border-hairline-soft bg-surface-soft text-ink"
                    >
                      <MaterialIcon name="image" size="sm" />
                      <span className="sr-only">{file.name}</span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))}
                      aria-label={`Ukloni ${file.name}`}
                      className="absolute -right-1.5 -top-1.5 flex size-5 cursor-pointer items-center justify-center rounded-full border border-hairline bg-surface-card text-ink"
                    >
                      <MaterialIcon name="close" size="xs" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </SectionCard>

        <SectionCard title="3. Dokaz i escrow" description="Potpisujete dvije transakcije u MetaMasku.">
          <Stepper steps={steps} />
        </SectionCard>
      </form>

      <aside className="flex w-full flex-col gap-4 lg:w-[360px] lg:shrink-0">
        <SectionCard title="Sažetak">
          {credential ? (
            <div className="flex w-full items-center gap-3">
              <CategoryTile icon={credential.icon} />
              <div className="flex min-w-0 flex-col">
                <p className="type-body-sm-strong text-ink">{credential.categoryLabel}</p>
                <p className="type-caption-sm text-mute">Kategorija {credential.categoryCode} iz certifikata</p>
              </div>
            </div>
          ) : (
            <p className="type-body-xs text-mute">Odaberite certifikat vlasništva.</p>
          )}
          <Divider />
          <dl className="flex w-full flex-col gap-4">
            <DetailRow label="Cijena procjene" value={formatMeurc(price)} />
            <DetailRow label="Procjenitelj dobiva" value={formatMeurc(assessor)} />
            <DetailRow label="Naknada platforme (10%)" value={formatMeurc(fee)} />
          </dl>
          <Divider />
          <dl className="flex w-full flex-col gap-4">
            <DetailRow label="U escrow ide" value={formatMeurc(price)} strong />
            <DetailRow label="Saldo novčanika" value={balance === null ? "—" : formatMeurc(balance)} />
          </dl>
          <Button
            type="submit"
            form={FORM_ID}
            className="w-full"
            disabled={busy || stage === 5 || credentials.length === 0}
            aria-describedby="job-post-refund-note"
          >
            {busy ? (
              <>
                <MaterialIcon name="progress_activity" size="sm" className="animate-spin" />
                Objavljujem…
              </>
            ) : (
              "Generiraj dokaz i objavi"
            )}
          </Button>
          {insufficient ? (
            <p role="alert" className="flex items-start gap-1 type-caption-sm text-accent-red">
              <MaterialIcon name="error" size="sm" className="mt-0.5" />
              Saldo novčanika nije dovoljan za escrow.
            </p>
          ) : null}
          <p id="job-post-refund-note" className="type-caption-sm text-mute">
            Ako nitko ne prihvati u roku od 24 h, iznos vam se vraća u cijelosti.
          </p>
          {flowError ? (
            <p role="alert" className="flex items-start gap-1 type-caption-sm text-accent-red">
              <MaterialIcon name="error" size="sm" className="mt-0.5" />
              {flowError}
            </p>
          ) : null}
          {unsaved ? (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => saveJob(unsaved).catch((err: Error) => setFlowError(err.message))}
            >
              Ponovno spremi posao
            </Button>
          ) : null}
          {stage === 5 && postedJobId !== null ? (
            <Callout tone="success" title={`Posao #${postedJobId} je objavljen`}>
              Iznos je zaključan u escrow, a posao je u statusu Otvoren.{" "}
              <Link href="/client/jobs" className="underline">
                Natrag na moje poslove
              </Link>
            </Callout>
          ) : null}
        </SectionCard>

        <SectionCard title="Kako se traži procjenitelj">
          <WaveIndicator current={1} note="Krećemo s procjeniteljima do 20 km. Prvi koji prihvati dobiva posao." />
        </SectionCard>
      </aside>
    </div>
  );
}
