"use client";

import * as React from "react";
import Link from "next/link";
import { useAccount } from "wagmi";
import { Button } from "@/components/ui";
import { Callout, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { submitAssessorApplicationAction } from "@/server/actions/assessors";
import { ASSESSOR_CATEGORIES } from "./data";
import {
  ON_CHAIN_NAME_MAX,
  applicationActionHint,
  applicationErrorSummary,
  assessorBackupJson,
  assessorSecretStorageKey,
  describeCategories,
  formatFileSize,
  toApplicationInput,
  validateAssessorApplication,
  type AssessorApplicationValues,
  type UploadedFileMeta,
} from "./logic";
import { CheckboxRow, DetailRow, Dropzone, FileRow, SecretBox, Stepper, TextField, downloadTextFile, type StepItem } from "./ui";

type SubmitState = "idle" | "submitting" | "submitted";

const EMPTY: AssessorApplicationValues = {
  onChainName: "",
  email: "",
  phone: "",
  baseAddress: "",
  categories: [],
  licenceNumber: "",
  licence: null,
  consent: false as unknown as true,
};

/**
 * Figma "Procjenitelj – Prijava" (55:2263) and its validation-error state "Prijava (greške)"
 * (55:2566). Errors appear after the first submit attempt and then update live.
 */
export function AssessorApplicationForm() {
  const [values, setValues] = React.useState<AssessorApplicationValues>(EMPTY);
  const [showErrors, setShowErrors] = React.useState(false);
  const [state, setState] = React.useState<SubmitState>("idle");
  const [secret, setSecret] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const licenceRef = React.useRef<File | null>(null);
  const alertRef = React.useRef<HTMLDivElement>(null);
  const { address } = useAccount();

  const validation = validateAssessorApplication(values);
  const licenceFile = values.licence as UploadedFileMeta | null;
  // A rejected file is flagged immediately; other fields wait for the first submit.
  const errors = showErrors
    ? validation.errors
    : licenceFile && validation.errors.licence
      ? { licence: validation.errors.licence }
      : {};
  const errorCount = Object.keys(validation.errors).length;
  const submitted = state === "submitted";

  const set = <K extends keyof AssessorApplicationValues>(key: K, value: AssessorApplicationValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const toggleCategory = (bit: number, checked: boolean) =>
    setValues((v) => ({
      ...v,
      categories: checked ? [...v.categories, bit].sort((a, b) => a - b) : v.categories.filter((b) => b !== bit),
    }));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    if (!validation.ok) {
      requestAnimationFrame(() => alertRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return;
    }
    const file = licenceRef.current;
    if (!address || !file) return setSubmitError("Spojite novčanik i prijavite se (SIWE) prije slanja.");
    setState("submitting");
    setSubmitError(null);
    try {
      const { assessorCommitment, generateAssessorSecret } = await import("@/lib/assessor-credential");
      // Reuse this wallet's stored secret so a retry never orphans one the user already exported.
      const storageKey = assessorSecretStorageKey(address);
      const assessorSecret = secret ?? localStorage.getItem(storageKey) ?? generateAssessorSecret();
      localStorage.setItem(storageKey, assessorSecret);
      setSecret(assessorSecret);

      const { encryptJobPayload, fileToPhoto } = await import("@/lib/job-encryption");
      // Same AES-GCM envelope as Job payloads; the licence PDF is its only attachment.
      const encrypted = await encryptJobPayload({ description: file.name, photos: [await fileToPhoto(file)] });
      const upload = await fetch("/api/ipfs", { method: "POST", body: encrypted.ciphertext });
      if (!upload.ok) {
        throw new Error(upload.status === 401 ? "Prijavite se (SIWE) prije slanja." : "Spremanje licence na IPFS nije uspjelo.");
      }
      const { cid } = (await upload.json()) as { cid: string };
      const result = await submitAssessorApplicationAction(
        toApplicationInput(values, {
          licenceCid: cid,
          licenceKey: encrypted.key,
          assessorCommitment: await assessorCommitment(assessorSecret),
        })
      );
      if (!result.ok) {
        throw new Error(
          result.status === 422
            ? "Bazna adresa nije pronađena na karti. Upišite je u obliku Ulica i broj, grad."
            : result.status === 409
              ? "Već imate prijavu na čekanju."
              : result.error
        );
      }
      setState("submitted");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
      setState("idle");
    }
  };

  const steps: StepItem[] = [
    {
      title: "Pošalji prijavu",
      description: submitted ? "Poslano danas · dokumenti učitani" : "Podaci i licenca idu super adminu na provjeru.",
      state: submitted ? "done" : "current",
    },
    {
      title: "Odobrenje super admina",
      description: "Obično unutar jednog radnog dana. Javit ćemo vam e-mailom.",
      state: submitted ? "current" : "upcoming",
    },
    { title: "Generiraj ZK dokaz", description: "Računa se u pregledniku, oko 5 sekundi.", state: "upcoming" },
    { title: "Registracija na lancu", description: "Transakcija register na AssessorRegistry.", state: "upcoming" },
  ];

  const fieldsLocked = state !== "idle";

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            Prijava procjenitelja
            <StatusBadge label={submitted ? "Na čekanju" : "Nacrt"} tone={submitted ? "attention" : "neutral"} />
          </span>
        }
        description="Ispunite podatke i učitajte licencu. Super admin ručno provjerava dokumente, obično unutar jednog radnog dana."
      />

      <div ref={alertRef} className="w-full scroll-mt-20 empty:hidden" aria-live="polite">
        {submitError ? (
          <Callout tone="danger" title="Prijava nije poslana">
            {submitError}
          </Callout>
        ) : null}
        {showErrors && !validation.ok ? (
          <Callout tone="danger" title="Prijava nije poslana">
            {applicationErrorSummary(validation.errors)}
          </Callout>
        ) : null}
        {submitted ? (
          <Callout tone="success" title="Prijava je poslana">
            Super admin će pregledati dokumente, obično unutar jednog radnog dana. Javit ćemo vam e-mailom.{" "}
            <Link href="/assessor/register" className="font-semibold underline underline-offset-4">
              Pogledaj korak registracije
            </Link>
          </Callout>
        ) : null}
      </div>

      <div className="flex w-full flex-col items-start gap-6 lg:flex-row">
        <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
          <form onSubmit={onSubmit} noValidate className="w-full">
            <SectionCard
              title="Podaci za prijavu"
              description="Ime i kategorije bit će javni na lancu. Kontakt, adresa i licenca ostaju u backendu."
            >
              <fieldset disabled={fieldsLocked} className="flex w-full flex-col gap-4">
                <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-start">
                  <TextField
                    id="onChainName"
                    label="Ime na lancu"
                    placeholder="npr. Ivana Horvat"
                    autoComplete="name"
                    value={values.onChainName}
                    onChange={(e) => set("onChainName", e.target.value)}
                    error={errors.onChainName}
                    helper={`Javno vidljivo · ${values.onChainName.trim().length}/${ON_CHAIN_NAME_MAX} znakova`}
                  />
                  <TextField
                    id="email"
                    type="email"
                    label="E-mail"
                    placeholder="ime@primjer.hr"
                    autoComplete="email"
                    value={values.email}
                    onChange={(e) => set("email", e.target.value)}
                    error={errors.email}
                    helper="Samo u backendu, klijent ga vidi nakon dodjele"
                  />
                </div>
                <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-start">
                  <TextField
                    id="phone"
                    type="tel"
                    label="Telefon"
                    placeholder="+385 9x xxx xxxx"
                    autoComplete="tel"
                    value={values.phone}
                    onChange={(e) => set("phone", e.target.value)}
                    error={errors.phone}
                  />
                  <TextField
                    id="baseAddress"
                    label="Bazna adresa"
                    placeholder="Ulica i broj, grad"
                    autoComplete="street-address"
                    trailingIcon="location_on"
                    value={values.baseAddress}
                    onChange={(e) => set("baseAddress", e.target.value)}
                    error={errors.baseAddress}
                    helper="Ne ide na lanac, služi za valove 20 i 50 km"
                  />
                </div>

                <TextField
                  id="licenceNumber"
                  label="Broj licence"
                  placeholder="npr. HKPS-2024-0815"
                  value={values.licenceNumber}
                  onChange={(e) => set("licenceNumber", e.target.value)}
                  error={errors.licenceNumber}
                  helper="Vidi ga samo super admin. Na lanac ide samo njegov hash unutar dokaza."
                />

                <CategoryFieldset
                  selected={values.categories}
                  onToggle={toggleCategory}
                  error={errors.categories}
                />

                <div className="flex w-full flex-col gap-2">
                  <p className="type-body-xs text-ink" id="licence-label">
                    Licenca
                  </p>
                  {licenceFile && !errors.licence ? (
                    <FileRow
                      name={licenceFile.name}
                      meta={`${formatFileSize(licenceFile.size)} · šifrira se u pregledniku prije slanja`}
                      onRemove={
                        fieldsLocked
                          ? undefined
                          : () => {
                              licenceRef.current = null;
                              set("licence", null);
                            }
                      }
                    />
                  ) : (
                    <Dropzone
                      id="licence"
                      title="Povucite PDF licence ovdje ili odaberite datoteku"
                      hint="PDF do 10 MB · šifrira se u pregledniku prije slanja"
                      error={errors.licence}
                      errorTitle={licenceFile ? `${licenceFile.name} nije učitana` : "Licenca nije učitana"}
                      disabled={fieldsLocked}
                      onFile={(file) => {
                        licenceRef.current = file;
                        set("licence", { name: file.name, size: file.size, type: file.type });
                      }}
                    />
                  )}
                </div>

                <CheckboxRow
                  id="consent"
                  className="px-3"
                  label="Pristajem da se moje ime objavi na lancu"
                  description={errors.consent ?? "Ime ostaje trajno vidljivo u javnom registru procjenitelja."}
                  checked={values.consent === true}
                  error={Boolean(errors.consent)}
                  onCheckedChange={(checked) => set("consent", checked as true)}
                />

                <div className="flex w-full flex-wrap items-center gap-3">
                  <Button type="submit" disabled={fieldsLocked}>
                    {state === "submitting" ? "Šaljem…" : submitted ? "Prijava poslana" : "Pošalji prijavu"}
                  </Button>
                  <p className="min-w-0 flex-1 type-caption-sm text-mute">
                    {showErrors && !validation.ok
                      ? applicationActionHint(errorCount)
                      : "Prijavu možete urediti dok je super admin ne pregleda."}
                  </p>
                </div>
              </fieldset>
            </SectionCard>
          </form>

          <OnChainSummaryCard
            name={values.onChainName.trim() || "Ime na lancu iz forme"}
            categories={describeCategories(values.categories)}
            validUntil="Postavlja super admin"
          />
        </div>

        <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[400px]">
          <SectionCard title="Status registracije">
            <Stepper steps={steps} />
          </SectionCard>
          <SectionCard
            title="Tajna procjenitelja"
            description="Generira se u ovom pregledniku kad pošaljete prijavu. Platforma dobiva samo njezin commitment."
          >
            <SecretBox>
              {secret ? `assessorSecret · ${secret.slice(0, 6)}…••••` : "assessorSecret · još ne postoji"}
            </SecretBox>
            {secret ? (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => downloadTextFile("assessor-secret.json", assessorBackupJson(secret, null), "application/json")}
              >
                Izvezi kao JSON
              </Button>
            ) : (
              <Button
                variant="secondary"
                className="w-full"
                aria-disabled="true"
                title="Tajna još ne postoji — nastaje kad pošaljete prijavu."
                onClick={(e) => e.preventDefault()}
              >
                Izvezi kao JSON
              </Button>
            )}
          </SectionCard>
        </aside>
      </div>
    </>
  );
}

/** Kategorije block: Vozila + Plovila checkbox grids (Figma "category groups" 68:2900). */
export function CategoryFieldset({
  selected,
  onToggle,
  error,
  readOnly,
}: {
  selected: readonly number[];
  onToggle?: (bit: number, checked: boolean) => void;
  error?: string;
  readOnly?: boolean;
}) {
  return (
    <fieldset className="flex w-full flex-col gap-2" aria-describedby={readOnly ? undefined : "categories-hint"}>
      <legend className="mb-2 type-body-xs text-ink">Kategorije</legend>
      <div className="flex w-full flex-col gap-4">
        {(["Vozila", "Plovila"] as const).map((group) => (
          <div key={group} className="flex w-full flex-col gap-2">
            <p className="type-caption-md text-ink">{group}</p>
            <div className="grid w-full grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              {ASSESSOR_CATEGORIES.filter((c) => c.group === group).map((c) => (
                <CheckboxRow
                  key={c.bit}
                  id={`category-${c.bit}`}
                  label={c.label}
                  description={c.description}
                  checked={selected.includes(c.bit)}
                  error={Boolean(error)}
                  readOnly={readOnly}
                  onCheckedChange={(checked) => onToggle?.(c.bit, checked)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      {readOnly ? null : (
        <p id="categories-hint" className={error ? "type-caption-sm text-accent-red" : "type-caption-sm text-mute"}>
          {error ?? "Odaberite barem jednu od 14 kategorija. Na lanac ide kao bitmaska."}
        </p>
      )}
    </fieldset>
  );
}

/** Figma "card: Što ide na lanac" — public on-chain fields + nullifier Callout. */
export function OnChainSummaryCard({
  name,
  categories,
  validUntil,
}: {
  name: string;
  categories: string;
  validUntil: string;
}) {
  return (
    <SectionCard title="Što ide na lanac">
      <dl className="flex w-full flex-col gap-4">
        <DetailRow label="Ime" value={name} />
        <DetailRow label="Kategorije" value={categories} />
        <DetailRow label="Rok certifikata" value={validUntil} />
        <DetailRow label="Broj licence" value="Ostaje skriven u dokazu" />
      </dl>
      <Callout tone="purple" icon="verified_user" title="Nullifier sprječava dvostruku registraciju">
        Isti certifikat ne može se iskoristiti dvaput. Dokaz je vezan uz vašu adresu, pa ga nitko ne može preuzeti.
      </Callout>
    </SectionCard>
  );
}
