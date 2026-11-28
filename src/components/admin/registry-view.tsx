"use client";

import * as React from "react";
import { Callout, CategoryTile, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { Button, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";
import {
  OWNERSHIP_CREDENTIALS,
  OWNERSHIP_STATUS_LABEL,
  REGISTRY_CATEGORIES,
  REGISTRY_PUBLIC_KEY,
  type OwnershipCredential,
} from "./data";
import {
  CRITERION_META,
  describeCriteria,
  formatHrDate,
  parseCriterion,
  shortAddress,
  validateAssetIdentifier,
  validateExpiryDate,
  validateTreasuryAddress,
  type CriterionKind,
} from "./logic";
import { ActionStatus, AdminCell, AdminField, AdminRow, AdminTable, simulateTransaction } from "./ui";

const COLUMNS = [
  { key: "owner", label: "Vlasnik" },
  { key: "category", label: "Kategorija", width: 182 },
  { key: "valid", label: "Vrijedi do", width: 132 },
  { key: "status", label: "Status", width: 162 },
];

const CRITERIA_HELPER =
  "Ovisi o kategoriji: nosivost (t) za teretna i priključna vozila, obujam (cm³) za motocikle, broj sjedala za autobuse, duljina i snaga motora za plovila.";

interface FormState {
  owner: string;
  assetId: string;
  categoryBit: number;
  criteria: Partial<Record<CriterionKind, string>>;
  validUntil: string;
}

const INITIAL_FORM: FormState = {
  owner: "",
  assetId: "",
  categoryBit: 0,
  criteria: {},
  validUntil: "31. 12. 2026.",
};

function categoryLabel(bit: number) {
  const c = REGISTRY_CATEGORIES.find((x) => x.bit === bit);
  return c ? (c.code ? `${c.label} (${c.code})` : c.label) : "";
}

export function RegistryView() {
  const [issued, setIssued] = React.useState<OwnershipCredential[]>(OWNERSHIP_CREDENTIALS);
  const [form, setForm] = React.useState<FormState>(INITIAL_FORM);
  const [submitted, setSubmitted] = React.useState(false);
  const [touched, setTouched] = React.useState<Record<string, boolean>>({});
  const [state, setState] = React.useState<"idle" | "pending" | "success">("idle");
  const [copied, setCopied] = React.useState(false);

  const category = REGISTRY_CATEGORIES.find((c) => c.bit === form.categoryBit) ?? REGISTRY_CATEGORIES[0];
  const owner = validateTreasuryAddress(form.owner);
  const assetId = validateAssetIdentifier(form.assetId);
  const validUntil = validateExpiryDate(form.validUntil);
  const criteria = category.criteria.map((kind) => ({ kind, result: parseCriterion(kind, form.criteria[kind] ?? "") }));
  const valid = owner.ok && assetId.ok && validUntil.ok && criteria.every((c) => c.result.ok);

  const show = (field: string) => submitted || touched[field];
  const touch = (field: string) => () => setTouched((t) => ({ ...t, [field]: true }));
  const pending = state === "pending";

  const issue = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!valid || pending || !owner.ok || !validUntil.ok) return;
    setState("pending");
    // TODO: on-chain/ZK — hash the identifier with Poseidon in the browser (circomlibjs), then a Server Action
    // signs the ownership Credential with REGISTRY_EDDSA_PRIVATE_KEY and stores only the hash in PostgreSQL.
    await simulateTransaction();
    const values = Object.fromEntries(
      criteria.map((c) => [c.kind, c.result.ok ? c.result.value : 0])
    ) as Partial<Record<CriterionKind, number>>;
    setIssued((prev) => [
      {
        id: `oc-${Date.now()}`,
        owner: owner.value,
        categoryBit: category.bit,
        criteria: describeCriteria(category, values),
        validUntil: formatHrDate(validUntil.value),
        status: "awaiting",
      },
      ...prev,
    ]);
    setForm(INITIAL_FORM);
    setTouched({});
    setSubmitted(false);
    setState("success");
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(`registryAx ${REGISTRY_PUBLIC_KEY.ax}\nregistryAy ${REGISTRY_PUBLIC_KEY.ay}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Super admin", href: "/admin" }, { label: "Registar (simulacija)" }]}
        actions={
          <Button variant="secondary" onClick={copyKey} aria-live="polite">
            {copied ? "Kopirano" : "Kopiraj javni ključ"}
          </Button>
        }
      />
      <PageContent>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              Registar vozila i plovila
              <StatusBadge label="Simulacija" tone="neutral" />
            </span>
          }
          description="Glumi MUP/CVH i lučku kapetaniju. Izdaje potpisane certifikate o vlasništvu koje klijent koristi za ZK dokaz."
        />
        <Callout tone="warning" title="Ovo nije pravi registar">
          Podaci se unose ručno za demo. Certifikat potpisuje zaseban EdDSA ključ Registra, odvojen od ključa za
          procjenitelje.
        </Callout>

        <div className="flex w-full flex-col gap-6 lg:flex-row lg:items-start">
          <div className="flex w-full shrink-0 flex-col gap-4 lg:w-[440px]">
            <SectionCard title="Izdaj certifikat vlasništva">
              <form onSubmit={issue} noValidate className="flex flex-col gap-4">
                <AdminField
                  id="registry-owner"
                  label="Adresa vlasnika"
                  helper="Klijent preuzima certifikat kad se prijavi ovom adresom."
                  error={show("owner") && !owner.ok ? owner.error : null}
                  value={form.owner}
                  placeholder="0x…"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setForm({ ...form, owner: e.target.value })}
                  onBlur={touch("owner")}
                  disabled={pending}
                />
                <AdminField
                  id="registry-asset"
                  label="VIN, registracija ili broj plovila"
                  helper="Hashira se u pregledniku Poseidonom. U bazu ide samo hash."
                  error={show("asset") && !assetId.ok ? assetId.error : null}
                  value={form.assetId}
                  placeholder="ZG 1234-AB"
                  autoComplete="off"
                  onChange={(e) => setForm({ ...form, assetId: e.target.value })}
                  onBlur={touch("asset")}
                  disabled={pending}
                />
                <div className="flex flex-col gap-1">
                  <Label htmlFor="registry-category" className="type-body-xs text-ink">
                    Kategorija
                  </Label>
                  <Select
                    value={String(form.categoryBit)}
                    onValueChange={(v) => setForm({ ...form, categoryBit: Number(v), criteria: {} })}
                    disabled={pending}
                  >
                    <SelectTrigger id="registry-category">
                      <SelectValue>{categoryLabel(form.categoryBit)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {REGISTRY_CATEGORIES.map((c) => (
                        <SelectItem key={c.bit} value={String(c.bit)}>
                          {categoryLabel(c.bit)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1">
                  <div className={criteria.length > 1 ? "grid grid-cols-2 gap-3" : "flex flex-col"}>
                    {criteria.map(({ kind, result }) => (
                      <AdminField
                        key={kind}
                        id={`registry-criterion-${kind}`}
                        label={CRITERION_META[kind].label}
                        error={show(kind) && !result.ok ? result.error : null}
                        value={form.criteria[kind] ?? ""}
                        inputMode="decimal"
                        placeholder={kind === "lengthM" ? "7,5" : kind === "powerKw" ? "85" : ""}
                        onChange={(e) =>
                          setForm({ ...form, criteria: { ...form.criteria, [kind]: e.target.value } })
                        }
                        onBlur={touch(kind)}
                        disabled={pending}
                      />
                    ))}
                  </div>
                  <p className="type-caption-sm text-mute">{CRITERIA_HELPER}</p>
                </div>
                <AdminField
                  id="registry-valid-until"
                  label="Rok valjanosti"
                  error={show("validUntil") && !validUntil.ok ? validUntil.error : null}
                  value={form.validUntil}
                  inputMode="numeric"
                  onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                  onBlur={touch("validUntil")}
                  disabled={pending}
                />
                <Button type="submit" className="w-full" aria-disabled={pending || undefined}>
                  {pending ? "Potpisivanje…" : "Izdaj i potpiši certifikat"}
                </Button>
                {pending ? (
                  <ActionStatus state="pending">Registar potpisuje certifikat EdDSA ključem…</ActionStatus>
                ) : state === "success" ? (
                  <ActionStatus state="success">Certifikat je izdan i čeka da ga klijent preuzme.</ActionStatus>
                ) : submitted && !valid ? (
                  <ActionStatus state="error">Ispravite označena polja.</ActionStatus>
                ) : null}
              </form>
            </SectionCard>

            <SectionCard title="Ključ Registra" description="Ugovor JobMarket provjerava da dokaz koristi ovaj javni ključ.">
              {(["ax", "ay"] as const).map((k) => (
                <code
                  key={k}
                  title={REGISTRY_PUBLIC_KEY[k]}
                  className="block w-full truncate rounded-sm bg-surface-soft px-3 py-2 type-code-xs text-ink"
                >
                  registry{k === "ax" ? "Ax" : "Ay"} {shortAddress(REGISTRY_PUBLIC_KEY[k])}
                </code>
              ))}
            </SectionCard>
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <h2 className="type-body-sm-strong text-ink">Izdani certifikati</h2>
            <AdminTable columns={COLUMNS} minWidth={620} caption="Izdani certifikati vlasništva">
              {issued.map((c) => {
                const cat = REGISTRY_CATEGORIES.find((x) => x.bit === c.categoryBit);
                return (
                  <AdminRow key={c.id}>
                    <AdminCell className="type-code-xs" title={c.owner}>
                      {shortAddress(c.owner)}
                    </AdminCell>
                    <AdminCell>
                      <div className="flex items-center gap-2">
                        <CategoryTile icon={cat?.icon ?? "help"} />
                        <div className="flex min-w-0 flex-col whitespace-nowrap">
                          <span className="truncate type-body-xs text-ink">{cat?.label}</span>
                          <span className="truncate type-caption-sm text-mute">{c.criteria}</span>
                        </div>
                      </div>
                    </AdminCell>
                    <AdminCell className="whitespace-nowrap">{c.validUntil}</AdminCell>
                    <AdminCell>
                      <StatusBadge
                        label={OWNERSHIP_STATUS_LABEL[c.status]}
                        tone={c.status === "claimed" ? "success" : "attention"}
                      />
                    </AdminCell>
                  </AdminRow>
                );
              })}
            </AdminTable>
          </div>
        </div>
      </PageContent>
    </>
  );
}
