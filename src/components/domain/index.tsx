/**
 * Shared Veles domain components, built from the Figma design-system page
 * (Status Badge, Category Tile, Stat Tile, Tab, Job Card, Callout, page header).
 * Used across Client, Assessor and Super Admin screens.
 */
import * as React from "react";
import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { MaterialIcon } from "@/components/ui";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ Page header */

/** Figma "page header": heading/lg title + body/xs description. */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex w-full flex-wrap items-start gap-4", className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 className="type-heading-lg">{title}</h1>
        {description ? <p className="type-body-xs text-mute">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Status Badge */

export type StatusTone = "info" | "purple" | "attention" | "success" | "danger" | "neutral";

const STATUS_DOT: Record<StatusTone, string> = {
  info: "bg-accent-blue",
  purple: "bg-accent-purple",
  attention: "bg-primary",
  success: "bg-accent-green",
  danger: "bg-accent-red",
  neutral: "bg-mute",
};

const STATUS_FILL: Record<StatusTone, string> = {
  info: "bg-accent-blue-soft",
  purple: "bg-accent-purple-soft",
  attention: "bg-surface-soft",
  success: "bg-accent-green-soft",
  danger: "bg-accent-red-soft",
  neutral: "bg-surface-soft",
};

/**
 * Figma tone mapping: Otvoren=Info, Dodijeljen=Purple, Izvještaj predan / Na čekanju=Attention,
 * Završen / Aktivan=Success, U sporu / Opozvan=Danger, Otkazan / Istekao=Neutral.
 */
export const STATUS_TONES: Record<string, StatusTone> = {
  Otvoren: "info",
  Dodijeljen: "purple",
  "Izvještaj predan": "attention",
  "Na čekanju": "attention",
  Završen: "success",
  Aktivan: "success",
  "U sporu": "danger",
  Opozvan: "danger",
  Otkazan: "neutral",
  Istekao: "neutral",
};

/** Figma "Status Badge" (28:223): pill, ink text for AA contrast, the dot carries the hue. */
export function StatusBadge({
  label,
  tone,
  className,
}: {
  label: string;
  tone?: StatusTone;
  className?: string;
}) {
  const t = tone ?? STATUS_TONES[label] ?? "neutral";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 type-caption-sm text-ink",
        STATUS_FILL[t],
        className
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", STATUS_DOT[t])} />
      {label}
    </span>
  );
}

/* ------------------------------------------------------------------ Category Tile */

/**
 * Asset categories in Credential bit order, exactly as listed in Figma "Category Tile" (28:285):
 * row 1 vozila (M1, N1–N3, L, M2/M3, O, traktori i radni strojevi, G), row 2 plovila
 * (brodice … plovila u gradnji). Bit 0 = osobni automobil … bit 13 = plovilo u gradnji, so
 * "osobni automobili + teretna vozila" = bitmaska 3. This is the single source of truth —
 * never reorder entries, as the bit index is committed in Credentials.
 */
export const ASSET_CATEGORIES = [
  { bit: 0, group: "Vozila", code: "M1", label: "Osobni automobil", pluralLabel: "Osobni automobili", description: "M1 · snaga motora (kW)", icon: "directions_car" },
  { bit: 1, group: "Vozila", code: "N1–N3", label: "Teretno vozilo", pluralLabel: "Teretna vozila", description: "N1–N3 · nosivost (t)", icon: "local_shipping" },
  { bit: 2, group: "Vozila", code: "L", label: "Motocikl", pluralLabel: "Motocikli, mopedi i četverocikli", description: "L · obujam (cm³), električni u kW", icon: "two_wheeler" },
  { bit: 3, group: "Vozila", code: "M2/M3", label: "Autobus", pluralLabel: "Autobusi", description: "M2, M3 · broj sjedala i namjena", icon: "directions_bus" },
  { bit: 4, group: "Vozila", code: "O", label: "Priključno vozilo", pluralLabel: "Priključna vozila", description: "O · nosivost (t)", icon: "rv_hookup" },
  { bit: 5, group: "Vozila", code: undefined, label: "Traktor ili radni stroj", pluralLabel: "Traktori i radni strojevi", description: "Snaga (kW) ili vrsta stroja", icon: "agriculture" },
  { bit: 6, group: "Vozila", code: "G", label: "Specijalno vozilo", pluralLabel: "Specijalna vozila", description: "G · namjena uz nosivost ili snagu", icon: "fire_truck" },
  { bit: 7, group: "Plovila", code: undefined, label: "Brodica", pluralLabel: "Brodice", description: "Do 15 m · motor iznad 15 kW", icon: "directions_boat" },
  { bit: 8, group: "Plovila", code: undefined, label: "Jahta", pluralLabel: "Jahte", description: "Iznad 15 m · obvezno i kasko", icon: "sailing" },
  { bit: 9, group: "Plovila", code: undefined, label: "Jedrilica", pluralLabel: "Jedrilice", description: "Jarbol, jedra, pomoćni motor", icon: "sailing" },
  { bit: 10, group: "Plovila", code: undefined, label: "Brzo plovilo", pluralLabel: "Brza plovila", description: "Gliseri i jet-ski", icon: "speed" },
  { bit: 11, group: "Plovila", code: undefined, label: "Gospodarsko plovilo", pluralLabel: "Gospodarska plovila", description: "Charter i prijevoz putnika", icon: "directions_boat_filled" },
  { bit: 12, group: "Plovila", code: undefined, label: "Ribarski ili radni brod", pluralLabel: "Ribarski i radni brodovi", description: "Iznad 15 m ili 15 GT", icon: "anchor" },
  { bit: 13, group: "Plovila", code: undefined, label: "Plovilo u gradnji", pluralLabel: "Plovila u gradnji ili na suhom vezu", description: "Požar, krađa, nepogode", icon: "construction" },
] as const;

export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

/** Figma "Category Tile": 32px soft square holding a 16px Material Symbol. */
export function CategoryTile({
  icon,
  className,
  label,
}: {
  icon: string;
  className?: string;
  label?: string;
}) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-md border border-hairline-soft bg-surface-soft text-ink",
        className
      )}
    >
      <MaterialIcon name={icon} size="sm" />
    </span>
  );
}

/* ------------------------------------------------------------------ Stat Tile */

/** Figma "Stat Tile" (29:273): label / display value / hint. */
export function StatTile({
  label,
  value,
  hint,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col gap-1 rounded-md border border-hairline bg-surface-card p-6",
        className
      )}
    >
      <p className="type-caption-sm text-mute">{label}</p>
      <p className="text-[24px] font-bold leading-[1.33] tracking-[-0.6px] text-ink">{value}</p>
      {hint ? <p className="type-caption-sm text-body">{hint}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Filter Tab */

const filterTabVariants = cva(
  "inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border px-3 py-1 type-body-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]",
  {
    variants: {
      active: {
        true: "border-hairline bg-surface-card text-ink",
        false: "border-transparent text-body hover:bg-surface-soft",
      },
    },
    defaultVariants: { active: false },
  }
);

type FilterTabBase = VariantProps<typeof filterTabVariants> & {
  label: React.ReactNode;
  count?: React.ReactNode;
  className?: string;
};

/**
 * Figma "Tab" (28:233): page-level filter tab with optional counter.
 * Renders a Link when `href` is given, otherwise a button (use `onClick`).
 */
export function FilterTab({
  label,
  count,
  active,
  className,
  href,
  onClick,
}: FilterTabBase & { href?: string; onClick?: () => void }) {
  const body = (
    <>
      <span>{label}</span>
      {count !== undefined ? <span className="type-caption-sm text-body">{count}</span> : null}
    </>
  );
  const classes = cn(filterTabVariants({ active: Boolean(active) }), className);
  if (href) {
    return (
      <Link href={href} className={classes} aria-current={active ? "page" : undefined}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={classes} aria-pressed={Boolean(active)}>
      {body}
    </button>
  );
}

export function FilterTabs({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex w-full flex-wrap items-start gap-1", className)}>{children}</div>;
}

/* ------------------------------------------------------------------ Group title */

/** Figma "group title": body/sm-strong label + soft count chip. */
export function GroupTitle({ title, count }: { title: React.ReactNode; count?: React.ReactNode }) {
  return (
    <div className="flex w-full items-center gap-2">
      <h2 className="type-body-sm-strong text-ink">{title}</h2>
      {count !== undefined ? (
        <span className="rounded-sm bg-surface-soft px-2 py-0.5 type-caption-sm text-body">{count}</span>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Job Card */

/**
 * Figma "Job Card" (29:244): category tile, title, status badge, public damage summary, then a
 * hairline-divided footer with escrow amount · wave · distance and one action.
 * Flat on cream: white fill, 1px hairline, 6px radius, 24px padding, no shadow.
 */
export function JobCard({
  icon,
  title,
  subtitle,
  status,
  statusTone,
  summary,
  meta,
  action,
  className,
}: {
  icon: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  status?: string;
  statusTone?: StatusTone;
  summary?: React.ReactNode;
  meta?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <article
      className={cn(
        "flex w-full flex-col gap-4 rounded-md border border-hairline bg-surface-card p-6",
        className
      )}
    >
      <div className="flex w-full items-start gap-3">
        <CategoryTile icon={icon} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="type-body-sm-strong text-ink">{title}</h3>
          {subtitle ? <p className="type-caption-sm text-mute">{subtitle}</p> : null}
        </div>
        {status ? <StatusBadge label={status} tone={statusTone} /> : null}
      </div>
      {summary ? <p className="type-body-xs text-body">{summary}</p> : null}
      {meta || action ? (
        <div className="flex w-full flex-wrap items-center gap-2 border-t border-hairline-soft pt-4">
          <p className="min-w-0 flex-1 type-caption-sm text-mute">{meta}</p>
          {action}
        </div>
      ) : null}
    </article>
  );
}

/* ------------------------------------------------------------------ Callout */

const calloutVariants = cva("flex w-full items-start gap-3 rounded-md px-6 py-4 text-ink", {
  variants: {
    tone: {
      info: "bg-accent-blue-soft",
      success: "bg-accent-green-soft",
      warning: "bg-accent-red-soft",
      danger: "bg-accent-red-soft",
      purple: "bg-accent-purple-soft",
      neutral: "bg-surface-soft",
    },
  },
  defaultVariants: { tone: "info" },
});

const CALLOUT_ICON: Record<NonNullable<VariantProps<typeof calloutVariants>["tone"]>, string> = {
  info: "info",
  success: "check_circle",
  warning: "error",
  danger: "error",
  purple: "shield",
  neutral: "info",
};

/**
 * Figma "Callout" (28:315): inline notice for in-app explanations (ZK proof, escrow, simulated
 * Registry, errors). Pastel fills inside content areas only — never as card backgrounds.
 */
export function Callout({
  title,
  children,
  tone,
  icon,
  className,
}: VariantProps<typeof calloutVariants> & {
  title?: React.ReactNode;
  children?: React.ReactNode;
  icon?: string;
  className?: string;
}) {
  const t = tone ?? "info";
  return (
    <div role="note" className={cn(calloutVariants({ tone: t }), className)}>
      <MaterialIcon name={icon ?? CALLOUT_ICON[t]} size="sm" className="mt-1" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 type-body-sm">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Section card */

/** Plain content card used for form sections and detail panels (white, hairline, 6px, 24px). */
export function SectionCard({
  title,
  description,
  actions,
  className,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex w-full flex-col gap-4 rounded-md border border-hairline bg-surface-card p-6",
        className
      )}
    >
      {title || description || actions ? (
        <div className="flex w-full items-start gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {title ? <h2 className="type-body-strong text-ink">{title}</h2> : null}
            {description ? <p className="type-caption-sm text-mute">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ Step / Stepper */

export type StepState = "done" | "current" | "upcoming";

export interface StepItem {
  title: React.ReactNode;
  description?: React.ReactNode;
  state: StepState;
}

/** Figma "Step" (29:296): Done = green check, Current = ink, Upcoming = outlined. */
export function Step({ index, title, description, state }: StepItem & { index: number }) {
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
        {state === "done" ? <MaterialIcon name="check" size="xs" aria-label="Završeno" /> : index}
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

export function Stepper({ steps, className }: { steps: StepItem[]; className?: string }) {
  return (
    <ol className={cn("flex w-full flex-col gap-3", className)}>
      {steps.map((step, i) => (
        <Step key={i} index={i + 1} {...step} />
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ Detail row */

/** Label / value row (Figma "row: …"): body label left, ink value right. Use inside a <dl>. */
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

/* ------------------------------------------------------------------ Tx Link */

export const SEPOLIA_TX_URL = "https://sepolia.etherscan.io/tx/";

/** "0x8f3a…1c2b" for long hashes; short display strings pass through unchanged. */
export function shortHash(hash: string): string {
  return hash.length > 12 ? `${hash.slice(0, 6)}…${hash.slice(-4)}` : hash;
}

/** Figma "Tx Link" (29:362): shortened hash in code/xs teal + open_in_new, to Sepolia Etherscan. */
export function TxLink({ hash, className }: { hash: string; className?: string }) {
  return (
    <a
      href={`${SEPOLIA_TX_URL}${encodeURIComponent(hash)}`}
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
      <span className="sr-only">(otvara Sepolia Etherscan)</span>
    </a>
  );
}

/* ------------------------------------------------------------------ File row */

/** Figma "file" row: description icon, name + meta, then an optional remove button or trailing slot. */
export function FileRow({
  name,
  meta,
  onRemove,
  trailing,
  className,
}: {
  name: string;
  meta: React.ReactNode;
  onRemove?: () => void;
  trailing?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex w-full items-center gap-3 rounded-md border border-hairline-soft bg-surface-doc px-4 py-3",
        className
      )}
    >
      <MaterialIcon name="description" size="sm" className="text-ink" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate type-body-xs text-ink">{name}</span>
        <span className="truncate type-caption-sm text-mute">{meta}</span>
      </div>
      {trailing}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Ukloni ${name}`}
          className="flex size-8 cursor-pointer items-center justify-center rounded-md text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]"
        >
          <MaterialIcon name="close" size="sm" />
        </button>
      ) : null}
    </div>
  );
}
