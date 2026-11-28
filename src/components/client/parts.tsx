/**
 * Presentational pieces for the Client screens that are not (yet) in the shared
 * domain library: Step / stepper, Wave Indicator, Tx Link, detail rows, photo thumbs,
 * Search Input, Certificate Card and form field shell. All styling uses design tokens.
 */
import * as React from "react";
import { MaterialIcon } from "@/components/ui";
import { CategoryTile, StatusBadge, type StatusTone } from "@/components/domain";
import { cn } from "@/lib/utils";
import {
  etherscanTxUrl,
  shortHash,
  type CredentialStatus,
  type OwnershipCredential,
  type StepState,
} from "./data";

/* ------------------------------------------------------------------ Step (Figma 29:296) */

export function Step({
  index,
  title,
  description,
  state,
}: {
  index: number;
  title: React.ReactNode;
  description?: React.ReactNode;
  state: StepState;
}) {
  return (
    <li className="flex w-full items-start gap-3" aria-current={state === "current" ? "step" : undefined}>
      <span
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold leading-[1.33]",
          state === "done" && "bg-accent-green text-on-dark",
          state === "current" && "bg-ink text-surface-card",
          state === "upcoming" && "border border-hairline bg-surface-card text-mute"
        )}
      >
        {state === "done" ? (
          <MaterialIcon name="check" size="xs" aria-label="Završeno" />
        ) : (
          index
        )}
      </span>
      <div className={cn("flex min-w-0 flex-1 flex-col", state === "upcoming" && "text-mute")}>
        <p className={cn("type-body-xs", state !== "upcoming" && "text-ink")}>{title}</p>
        {description ? (
          <p className={cn("type-caption-sm", state !== "upcoming" && "text-mute")}>{description}</p>
        ) : null}
      </div>
    </li>
  );
}

export function Stepper({
  steps,
  className,
}: {
  steps: { title: React.ReactNode; description?: React.ReactNode; state: StepState }[];
  className?: string;
}) {
  return (
    <ol className={cn("flex w-full flex-col gap-3", className)}>
      {steps.map((step, i) => (
        <Step key={i} index={i + 1} {...step} />
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ Wave Indicator (29:351) */

const WAVES = [
  { label: "Val 1", range: "do 20 km" },
  { label: "Val 2", range: "do 50 km" },
  { label: "Val 3", range: "cijela HR" },
] as const;

/** Matching progress: current wave ink, past waves stone, future hairline-soft. */
export function WaveIndicator({ current, note }: { current: 1 | 2 | 3; note?: React.ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex w-full items-start gap-2">
        {WAVES.map((wave, i) => {
          const n = i + 1;
          return (
            <div key={wave.label} className="flex min-w-0 flex-1 flex-col gap-1">
              <span
                aria-hidden
                className={cn(
                  "h-1 w-full rounded-full",
                  n === current ? "bg-ink" : n < current ? "bg-stone" : "bg-hairline-soft"
                )}
              />
              <p className="flex flex-wrap gap-1 type-caption-sm">
                <span className={n === current ? "text-ink" : "text-mute"}>{wave.label}</span>
                <span className="text-mute">{wave.range}</span>
              </p>
            </div>
          );
        })}
      </div>
      {note ? <p className="type-caption-sm text-body">{note}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Tx Link (29:362) */

export function TxLink({ hash, className }: { hash: string; className?: string }) {
  return (
    <a
      href={etherscanTxUrl(hash)}
      target="_blank"
      rel="noreferrer"
      title={hash}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-sm py-0.5 type-code-xs text-link-teal hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]",
        className
      )}
    >
      {shortHash(hash)}
      <MaterialIcon name="open_in_new" size="sm" />
      <span className="sr-only">(otvara Etherscan)</span>
    </a>
  );
}

/* ------------------------------------------------------------------ Rows, dividers, thumbs */

export function Divider() {
  return <hr className="h-px w-full border-0 bg-hairline-soft" />;
}

/** Label / value row (Figma "row: …"): body label left, ink value right. */
export function DetailRow({
  label,
  value,
  strong,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  strong?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex w-full flex-wrap items-start gap-x-2 gap-y-0.5", className)}>
      <dt className="min-w-0 flex-1 type-body-xs text-body">{label}</dt>
      <dd className={cn("text-right text-ink", strong ? "type-body-sm-strong" : "type-body-xs")}>{value}</dd>
    </div>
  );
}

export function PhotoThumb({ label }: { label: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      title={label}
      className="flex h-[66px] w-[88px] shrink-0 items-center justify-center rounded-sm border border-hairline-soft bg-surface-soft text-ink"
    >
      <MaterialIcon name="image" size="sm" />
    </div>
  );
}

/* ------------------------------------------------------------------ Search Input (8:68) */

export function SearchField({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex h-9 w-full items-center gap-2 rounded-md border border-hairline bg-surface-card px-3 focus-within:border-2 focus-within:border-accent-blue focus-within:shadow-[0_0_0_3px_var(--color-focus-ring)] lg:w-[280px]",
        className
      )}
    >
      <MaterialIcon name="search" size="sm" className="text-mute" />
      <span className="sr-only">{label}</span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent type-body-md text-ink placeholder:text-mute focus:outline-none"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Očisti pretragu"
          className="flex size-5 cursor-pointer items-center justify-center rounded-sm text-mute hover:text-ink"
        >
          <MaterialIcon name="close" size="sm" />
        </button>
      ) : null}
    </label>
  );
}

/* ------------------------------------------------------------------ Card header row */

export function CardTitle({ title, description }: { title: React.ReactNode; description?: React.ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-0.5">
      <h2 className="type-body-strong text-ink">{title}</h2>
      {description ? <p className="type-caption-sm text-mute">{description}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Certificate Card (51:2180) */

const CREDENTIAL_TONE: Record<CredentialStatus, StatusTone> = {
  Valjan: "success",
  "Ističe uskoro": "attention",
  Istekao: "neutral",
};

/**
 * Client ownership Credential issued by the (simulated) Registry. Shows public data only:
 * category, validity and commitment — never VIN or registration.
 */
export function CertificateCard({
  credential,
  action,
}: {
  credential: OwnershipCredential;
  action?: React.ReactNode;
}) {
  return (
    <article className="flex w-full flex-col gap-4 rounded-md border border-hairline bg-surface-card p-6">
      <div className="flex w-full items-start gap-3">
        <CategoryTile icon={credential.icon} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="type-body-sm-strong text-ink">{credential.categoryLabel}</h3>
          <p className="type-caption-sm text-mute">Registar · izdan {credential.issuedAt}</p>
        </div>
        <StatusBadge label={credential.status} tone={CREDENTIAL_TONE[credential.status]} />
      </div>
      <dl className="flex w-full flex-col gap-2">
        <div className="flex w-full items-center gap-2">
          <dt className="min-w-0 flex-1 type-body-xs text-mute">Vrijedi do</dt>
          <dd className="type-body-sm-strong text-ink">{credential.validUntil}</dd>
        </div>
        <div className="flex w-full items-center gap-2">
          <dt className="min-w-0 flex-1 type-body-xs text-mute">Commitment</dt>
          <dd className="type-code-xs text-ink">{credential.commitment}</dd>
        </div>
        <div className="flex w-full items-center gap-2">
          <dt className="min-w-0 flex-1 type-body-xs text-mute">Korišten u objavama</dt>
          <dd className="type-body-sm-strong text-ink">{credential.usedInJobs}</dd>
        </div>
      </dl>
      <div className="flex w-full flex-wrap items-center gap-2 border-t border-hairline-soft pt-4">
        <p className="min-w-0 flex-1 type-caption-sm text-mute">{credential.footerNote}</p>
        {action}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ Form field (Text Input 8:33) */

/**
 * Label + control + helper text. In the error state the control gets a 2px accent-red border
 * (via `fieldControlClass`), an `error` icon and red helper text — never colour alone.
 */
export function FieldShell({
  id,
  label,
  helper,
  error,
  children,
}: {
  id: string;
  label: React.ReactNode;
  helper?: React.ReactNode;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex w-full flex-col gap-1">
      <label htmlFor={id} className="type-body-xs text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="flex items-start gap-1 type-caption-sm text-accent-red">
          <MaterialIcon name="error" size="sm" className="mt-0.5" />
          <span>{error}</span>
        </p>
      ) : helper ? (
        <p id={`${id}-helper`} className="type-caption-sm text-mute">
          {helper}
        </p>
      ) : null}
    </div>
  );
}

export function fieldControlClass(hasError: boolean, extra?: string) {
  return cn(
    "w-full rounded-md bg-surface-card text-ink placeholder:text-mute focus-visible:outline-none",
    hasError
      ? "border-2 border-accent-red"
      : "border border-hairline focus-visible:border-2 focus-visible:border-accent-blue focus-visible:shadow-[0_0_0_3px_var(--color-focus-ring)]",
    extra
  );
}

/** Trailing icon slot inside a 36px input (error icon wins over the decorative one). */
export function TrailingIcon({ name, error }: { name?: string; error?: boolean }) {
  const icon = error ? "error" : name;
  if (!icon) return null;
  return (
    <MaterialIcon
      name={icon}
      size="sm"
      className={cn("pointer-events-none absolute right-3 top-1/2 -translate-y-1/2", error ? "text-accent-red" : "text-ink")}
    />
  );
}
