"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  MaterialIcon,
} from "@/components/ui";
import { ASSET_CATEGORIES, Callout, FilterTab, FilterTabs, GroupTitle } from "@/components/domain";
import {
  filterCredentials,
  isCredentialUsable,
  type CredentialFilter,
  type OwnershipCredential,
} from "./data";
import { credentialRequestSchema, type CredentialRequestValues } from "./schema";
import { CertificateCard, FieldShell, SearchField, Stepper, TrailingIcon, fieldControlClass } from "./parts";

/* ------------------------------------------------------------------ Request dialog */

/**
 * "Zatraži certifikat": asks the (simulated) Registry for an ownership Credential.
 * Controlled by the parent so the Top Bar and the empty state can both open it.
 */
export function RequestCredentialDialog({
  open,
  onOpenChange,
  renewal,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  renewal?: OwnershipCredential | null;
}) {
  const [sent, setSent] = React.useState(false);
  const form = useForm<CredentialRequestValues>({
    resolver: zodResolver(credentialRequestSchema),
    defaultValues: { categoryBit: "", identifier: "" },
  });
  const { register, handleSubmit, formState, reset } = form;

  React.useEffect(() => {
    if (!open) return;
    setSent(false);
    const bit = renewal ? ASSET_CATEGORIES.find((c) => c.label === renewal.categoryLabel)?.bit : undefined;
    reset({ categoryBit: bit !== undefined ? String(bit) : "", identifier: "" });
  }, [open, renewal, reset]);

  const onSubmit = handleSubmit(() => {
    // TODO(on-chain): send the request to the simulated Registry (Super Admin) and store the
    // signed Credential + owner secret in browser storage only — never on-chain or in PostgreSQL.
    setSent(true);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{renewal ? "Zatraži obnovu certifikata" : "Zatraži certifikat vlasništva"}</DialogTitle>
            <DialogDescription>
              Podaci ostaju u vašem pregledniku. Registar potpisuje samo kategoriju, rok i commitment.
            </DialogDescription>
          </DialogHeader>
          {sent ? (
            <Callout tone="success" title="Zahtjev je poslan (demo)">
              Simulirani Registar obradit će zahtjev. Certifikat će se pojaviti ovdje nakon potpisa.
            </Callout>
          ) : (
            <>
              <FieldShell id="credential-category" label="Kategorija" error={formState.errors.categoryBit?.message}>
                <div className="relative w-full">
                  <select
                    id="credential-category"
                    aria-invalid={Boolean(formState.errors.categoryBit)}
                    className={fieldControlClass(
                      Boolean(formState.errors.categoryBit),
                      "h-9 cursor-pointer appearance-none px-3 pr-9 type-body-md"
                    )}
                    {...register("categoryBit")}
                  >
                    <option value="">Odaberite kategoriju…</option>
                    {ASSET_CATEGORIES.map((c) => (
                      <option key={c.bit} value={String(c.bit)}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <TrailingIcon name="keyboard_arrow_down" error={Boolean(formState.errors.categoryBit)} />
                </div>
              </FieldShell>
              <FieldShell
                id="credential-identifier"
                label="VIN, registracija ili broj plovila"
                helper="Unosite ga samo jednom; ne šalje se na lanac."
                error={formState.errors.identifier?.message}
              >
                <div className="relative w-full">
                  <input
                    id="credential-identifier"
                    type="text"
                    autoComplete="off"
                    aria-invalid={Boolean(formState.errors.identifier)}
                    className={fieldControlClass(Boolean(formState.errors.identifier), "h-9 px-3 pr-9 type-body-md")}
                    {...register("identifier")}
                  />
                  <TrailingIcon error={Boolean(formState.errors.identifier)} />
                </div>
              </FieldShell>
            </>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              {sent ? "Zatvori" : "Odustani"}
            </Button>
            {sent ? null : <Button type="submit">Pošalji zahtjev</Button>}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Top Bar "Zatraži certifikat" secondary action. */
export function RequestCredentialButton({ variant = "secondary" }: { variant?: "secondary" | "default" }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button type="button" variant={variant} onClick={() => setOpen(true)}>
        {variant === "default" ? <MaterialIcon name="add" size="sm" /> : null}
        Zatraži certifikat
      </Button>
      <RequestCredentialDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/* ------------------------------------------------------------------ Board */

function downloadCredentialCopy(credential: OwnershipCredential) {
  // Public fields only; the owner secret and VIN never leave browser storage.
  const payload = {
    category: credential.categoryLabel,
    categoryCode: credential.categoryCode,
    issuedAt: credential.issuedAt,
    validUntil: credential.validUntil,
    commitment: credential.commitment,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `certifikat-${credential.id}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function ClientCredentialsBoard({ credentials }: { credentials: OwnershipCredential[] }) {
  const [filter, setFilter] = React.useState<CredentialFilter>("all");
  const [query, setQuery] = React.useState("");
  const [renewal, setRenewal] = React.useState<OwnershipCredential | null>(null);

  const visible = filterCredentials(credentials, filter, query);
  const valid = visible.filter(isCredentialUsable);
  const expired = visible.filter((c) => !isCredentialUsable(c));
  const counts = {
    all: credentials.length,
    valid: credentials.filter(isCredentialUsable).length,
    expired: credentials.filter((c) => !isCredentialUsable(c)).length,
  };

  const tabs: { key: CredentialFilter; label: string }[] = [
    { key: "all", label: "Svi" },
    { key: "valid", label: "Valjani" },
    { key: "expired", label: "Istekli" },
  ];

  const renderCard = (credential: OwnershipCredential) => (
    <CertificateCard
      key={credential.id}
      credential={credential}
      action={
        credential.status === "Valjan" ? (
          <Button type="button" variant="secondary" onClick={() => downloadCredentialCopy(credential)}>
            <MaterialIcon name="download" size="sm" />
            Preuzmi kopiju
          </Button>
        ) : (
          <Button type="button" variant="secondary" onClick={() => setRenewal(credential)}>
            Zatraži obnovu
          </Button>
        )
      }
    />
  );

  return (
    <>
      <div className="flex w-full flex-col gap-3 border-b border-hairline-soft pb-3 lg:flex-row lg:items-center lg:gap-1">
        <FilterTabs className="flex-1">
          {tabs.map((tab) => (
            <FilterTab
              key={tab.key}
              label={tab.label}
              count={counts[tab.key]}
              active={filter === tab.key}
              onClick={() => setFilter(tab.key)}
            />
          ))}
        </FilterTabs>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Pretraži certifikate…"
          label="Pretraži certifikate"
        />
      </div>

      <Callout tone="info" icon="error" title="Privatni podaci ostaju kod vas">
        VIN, registracija i tajna vlasnika spremljeni su samo u ovom pregledniku. Na lanac idu kategorija, rok
        valjanosti i commitment.
      </Callout>

      {visible.length === 0 ? (
        <p className="w-full rounded-md border border-hairline bg-surface-card px-6 py-12 text-center type-body-xs text-mute">
          Nema certifikata za odabrani filter.
        </p>
      ) : null}

      {[
        { title: "Valjani", items: valid },
        { title: "Istekli", items: expired },
      ].map((group) =>
        group.items.length > 0 ? (
          <section key={group.title} aria-label={group.title} className="flex w-full flex-col gap-4 lg:gap-6">
            <GroupTitle title={group.title} count={group.items.length} />
            <div className="grid w-full grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {group.items.map(renderCard)}
            </div>
          </section>
        ) : null
      )}

      <RequestCredentialDialog
        open={renewal !== null}
        onOpenChange={(open) => !open && setRenewal(null)}
        renewal={renewal}
      />
    </>
  );
}

/* ------------------------------------------------------------------ Empty state (52:2325) */

export function ClientCredentialsEmptyState() {
  const [open, setOpen] = React.useState(false);
  return (
    <section className="flex w-full flex-col items-center gap-4 rounded-md border border-hairline bg-surface-card px-4 py-12 md:px-8 md:py-20">
      <span className="flex items-center justify-center rounded-full bg-surface-soft p-3 text-ink">
        <MaterialIcon name="workspace_premium" size="xl" />
      </span>
      <div className="flex max-w-[520px] flex-col items-center gap-2 text-center">
        <h2 className="type-heading-md">Još nemate certifikat vlasništva</h2>
        <p className="type-body-md text-body">
          Bez certifikata ne možete objaviti posao procjene. Zatražite ga od Registra za svoje vozilo ili plovilo: VIN
          ili registraciju unosite samo jednom i oni ostaju u vašem pregledniku.
        </p>
      </div>
      <Button type="button" onClick={() => setOpen(true)}>
        <MaterialIcon name="add" size="sm" />
        Zatraži certifikat
      </Button>
      <Stepper
        className="max-w-[440px] pt-4"
        steps={[
          {
            title: "Zatražite certifikat",
            description: "Odaberite kategoriju vozila ili plovila i unesite VIN, registraciju ili broj plovila.",
            state: "current",
          },
          {
            title: "Registar potpisuje certifikat",
            description: "Simulirani MUP/CVH ili lučka kapetanija provjeri podatke.",
            state: "upcoming",
          },
          {
            title: "Spremite ga u preglednik",
            description: "Nakon toga možete objaviti posao uz ZK dokaz vlasništva.",
            state: "upcoming",
          },
        ]}
      />
      <RequestCredentialDialog open={open} onOpenChange={setOpen} />
    </section>
  );
}
