"use client";

import * as React from "react";
import { Callout, FilterTab, PageHeader, SectionCard } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { Button } from "@/components/ui";
import { SAVED_PLATFORM_SETTINGS } from "./data";
import {
  WINDOW_PRESETS,
  analyzePlatformSettings,
  matchWindowPreset,
  type PlatformSettingsValues,
  type WindowKey,
  type WindowMode,
} from "./logic";
import { ActionStatus, AdminField, FieldInput, simulateTransaction } from "./ui";

const WINDOW_ROWS: { key: WindowKey; label: string; hint: string }[] = [
  { key: "wave", label: "Prozor vala", hint: "nakon toga ide sljedeći val" },
  { key: "accept", label: "Rok za prihvaćanje", hint: "zatim expireJob i povrat" },
  { key: "report", label: "Rok za izvještaj", hint: "zatim reclaimMissed" },
  { key: "autoRelease", label: "Automatska isplata", hint: "claimAutoRelease" },
];

const MODES: { mode: WindowMode; label: string }[] = [
  { mode: "production", label: "Produkcija" },
  { mode: "demo", label: "Demo" },
];

type SaveState =
  | { phase: "idle" }
  | { phase: "pending"; step: "setFee" | "setWindows" }
  | { phase: "success"; sent: string[] };

export function SettingsView() {
  const [saved, setSaved] = React.useState<PlatformSettingsValues>(SAVED_PLATFORM_SETTINGS);
  const [values, setValues] = React.useState<PlatformSettingsValues>(SAVED_PLATFORM_SETTINGS);
  const [save, setSave] = React.useState<SaveState>({ phase: "idle" });

  const analysis = analyzePlatformSettings(values, saved);
  const activeMode = matchWindowPreset(values.windows);
  const pending = save.phase === "pending";
  const saveDisabled = !analysis.canSave || pending;
  const reasonId = "settings-save-reason";

  const update = (patch: Partial<PlatformSettingsValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    if (save.phase === "success") setSave({ phase: "idle" });
  };

  const discard = () => {
    if (pending) return;
    setValues(saved);
    setSave({ phase: "idle" });
  };

  const submit = async () => {
    if (saveDisabled) return;
    const sent: string[] = [];
    // Each section is a separate transaction, signed one after another in MetaMask.
    if (analysis.feeDirty) {
      setSave({ phase: "pending", step: "setFee" });
      // TODO: on-chain — JobMarket `setFee(feeBps, treasury)` via wagmi `writeContract`, receipt verified with viem.
      await simulateTransaction();
      sent.push("setFee");
    }
    if (analysis.windowsDirty) {
      setSave({ phase: "pending", step: "setWindows" });
      // TODO: on-chain — JobMarket `setWindows(wave, accept, report, autoRelease)` in seconds.
      await simulateTransaction();
      sent.push("setWindows");
    }
    setSaved(values);
    setSave({ phase: "success", sent });
  };

  const disabledReason = pending ? "Spremanje je u tijeku." : analysis.disabledReason;

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Super admin", href: "/admin" }, { label: "Postavke platforme" }]}
        actions={
          <>
            <Button variant="secondary" onClick={discard} aria-disabled={!analysis.dirty || pending || undefined}>
              Odbaci promjene
            </Button>
            <Button
              onClick={submit}
              aria-disabled={saveDisabled || undefined}
              aria-describedby={saveDisabled ? reasonId : undefined}
              title={saveDisabled ? (disabledReason ?? undefined) : undefined}
              className={saveDisabled ? "cursor-not-allowed bg-surface-soft text-ash active:bg-surface-soft" : undefined}
            >
              {pending ? "Spremanje…" : "Spremi promjene"}
            </Button>
            <span id={reasonId} className="sr-only">
              {disabledReason}
            </span>
          </>
        }
      />
      <PageContent>
        <PageHeader
          title="Postavke platforme"
          description="Naknada i vremenski prozori za ugovor JobMarket. Promjene vrijede samo za poslove objavljene nakon spremanja."
        />

        {save.phase === "pending" ? (
          <ActionStatus state="pending">Potpišite transakciju {save.step} u MetaMasku i pričekajte potvrdu…</ActionStatus>
        ) : save.phase === "success" ? (
          <ActionStatus state="success">
            Promjene su spremljene ({save.sent.join(", ")}). Vrijede za nove poslove.
          </ActionStatus>
        ) : analysis.dirty && !analysis.valid ? (
          <ActionStatus state="error">{analysis.disabledReason}</ActionStatus>
        ) : null}

        <div className="flex w-full flex-col gap-4 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <SectionCard title="Naknada i treasury">
              <AdminField
                id="settings-fee"
                label="Naknada platforme"
                helper="Naplaćuje se samo pri isplati procjenitelju, nikad pri povratu klijentu."
                error={analysis.errors.fee}
                value={values.fee}
                inputMode="decimal"
                onChange={(e) => update({ fee: e.target.value })}
                disabled={pending}
              />
              <AdminField
                id="settings-treasury"
                label="Treasury adresa"
                error={analysis.errors.treasury}
                value={values.treasury}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => update({ treasury: e.target.value })}
                disabled={pending}
              />
            </SectionCard>
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <SectionCard title="Vremenski prozori" description="Za demo žiriju koristite kratke prozore.">
              <div className="flex flex-wrap gap-1" role="group" aria-label="Predložak prozora">
                {MODES.map((m) => (
                  <FilterTab
                    key={m.mode}
                    label={m.label}
                    active={activeMode === m.mode}
                    onClick={() => !pending && update({ windows: { ...WINDOW_PRESETS[m.mode] } })}
                  />
                ))}
              </div>
              <div className="flex flex-col">
                {WINDOW_ROWS.map((row) => {
                  const error = analysis.errors.windows[row.key];
                  const id = `settings-window-${row.key}`;
                  return (
                    <div
                      key={row.key}
                      className="flex w-full flex-col gap-2 border-b border-hairline-soft py-2 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="flex min-w-0 flex-1 flex-col">
                        <label htmlFor={id} className="type-body-xs text-ink">
                          {row.label}
                        </label>
                        <span id={`${id}-hint`} className="type-caption-sm text-mute">
                          Produkcija: {WINDOW_PRESETS.production[row.key]} · {row.hint}
                        </span>
                        {error ? (
                          <span id={`${id}-error`} className="type-caption-sm text-accent-red">
                            {error}
                          </span>
                        ) : null}
                      </div>
                      <FieldInput
                        id={id}
                        error={error}
                        value={values.windows[row.key]}
                        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
                        onChange={(e) => update({ windows: { ...values.windows, [row.key]: e.target.value } })}
                        disabled={pending}
                        className="sm:w-[160px] sm:shrink-0"
                      />
                    </div>
                  );
                })}
              </div>
            </SectionCard>
            <Callout tone="warning" title="Svaka sekcija je zasebna transakcija">
              Spremanje šalje setFee i setWindows redom. Potpisujete ih jednu po jednu u MetaMasku.
            </Callout>
          </div>
        </div>
      </PageContent>
    </>
  );
}
