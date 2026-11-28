/**
 * Local admin building blocks composed from the shared UI kit. These cover Figma details the shared
 * components cannot express yet (Material Symbols search icon, Text Input error state with icon,
 * Figma "table" header styling, Tx Link, file row). See the slice report for proposed upstreaming.
 */
import * as React from "react";
import {
  Input,
  Label,
  MaterialIcon,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import { SEPOLIA_TX_URL } from "./data";
import { shortAddress } from "./logic";

/* ------------------------------------------------------------------ Search */

/** Figma "Search Input" (8:68): 36px, Material `search` icon in mute. */
export function AdminSearch({
  value,
  onChange,
  placeholder = "Pretraži po imenu ili e-mailu…",
  label = "Pretraži",
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("relative flex w-full items-center sm:w-[280px]", className)}>
      <MaterialIcon name="search" size="sm" className="pointer-events-none absolute left-3 text-mute" />
      <Input
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="pl-9"
      />
    </div>
  );
}

/* ------------------------------------------------------------------ Text field */

/**
 * Figma "Text Input" (8:33) with label + helper. Error state: 2px accent/red border, `error` icon
 * and red helper text (never colour alone).
 */
export function AdminField({
  id,
  label,
  helper,
  error,
  className,
  inputClassName,
  ...inputProps
}: Omit<React.ComponentProps<"input">, "id"> & {
  id: string;
  label: React.ReactNode;
  helper?: React.ReactNode;
  error?: string | null;
  inputClassName?: string;
}) {
  const helperId = `${id}-helper`;
  const hasHelper = Boolean(error || helper);
  return (
    <div className={cn("flex w-full flex-col gap-1", className)}>
      <Label htmlFor={id} className="type-body-xs text-ink">
        {label}
      </Label>
      <FieldInput
        id={id}
        error={error}
        aria-describedby={hasHelper ? helperId : undefined}
        className={inputClassName}
        {...inputProps}
      />
      {hasHelper ? (
        <p id={helperId} className={cn("type-caption-sm", error ? "text-accent-red" : "text-mute")}>
          {error ?? helper}
        </p>
      ) : null}
    </div>
  );
}

/** Bare 36px input with the Figma error treatment (used inline in setting rows). */
export function FieldInput({
  error,
  className,
  ...props
}: React.ComponentProps<"input"> & { error?: string | null }) {
  return (
    <div className={cn("relative w-full", className)}>
      <Input
        aria-invalid={error ? true : undefined}
        className={cn(
          error &&
            "border-2 border-accent-red pr-9 focus-visible:border-accent-red"
        )}
        {...props}
      />
      {error ? (
        <MaterialIcon
          name="error"
          size="sm"
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink"
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Table */

export interface AdminColumn {
  key: string;
  label: string;
  /** Fixed Figma column width (px); omit for the flexible first column. */
  width?: number;
}

/**
 * Figma "table": surface/doc header with caption/sm mute labels, 56px rows, hairline-soft dividers,
 * selected row on canvas. Wraps the shared Table, which scrolls horizontally on narrow screens.
 */
export function AdminTable({
  columns,
  minWidth,
  caption,
  children,
}: {
  columns: AdminColumn[];
  minWidth: number;
  caption?: string;
  children: React.ReactNode;
}) {
  return (
    <Table style={{ minWidth }} className="table-fixed">
      {caption ? <caption className="sr-only">{caption}</caption> : null}
      <TableHeader className="bg-surface-doc [&_tr]:border-hairline-soft">
        <TableRow className="hover:bg-transparent">
          {columns.map((col) => (
            <TableHead
              key={col.key}
              style={col.width ? { width: col.width } : undefined}
              className="h-auto px-0 py-3 type-caption-sm normal-case text-mute first:pl-4 last:pr-4 [&:not(:first-child)]:pl-3"
            >
              {col.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  );
}

export function AdminRow({
  selected,
  className,
  ...props
}: React.HTMLAttributes<HTMLTableRowElement> & { selected?: boolean }) {
  return (
    <TableRow
      data-state={selected ? "selected" : undefined}
      aria-selected={selected}
      className={cn("min-h-14 data-[state=selected]:bg-canvas", className)}
      {...props}
    />
  );
}

export function AdminCell({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <TableCell
      className={cn(
        "px-0 py-3 type-body-xs text-ink first:pl-4 last:pr-4 [&:not(:first-child)]:pl-3",
        className
      )}
      {...props}
    />
  );
}

/** Name + e-mail stacked cell. */
export function PersonCell({ name, email }: { name: string; email: string }) {
  return (
    <div className="flex min-w-0 flex-col whitespace-nowrap">
      <span className="truncate type-body-xs text-ink">{name}</span>
      <span className="truncate type-caption-sm text-mute">{email}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ Detail rows & files */

/** Card key/value row: body label left, ink value right. */
export function DetailRow({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="flex w-full items-start gap-2 type-body-xs">
      <dt className="min-w-0 flex-1 text-body">{label}</dt>
      <dd className="max-w-[75%] text-right text-ink">{value}</dd>
    </div>
  );
}

/** Figma "Tx Link" (29:362): shortened hash in code/xs teal + open_in_new, to Sepolia Etherscan. */
export function TxLink({ hash, className }: { hash: string; className?: string }) {
  return (
    <a
      href={`${SEPOLIA_TX_URL}${hash}`}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "inline-flex shrink-0 items-center gap-1 py-0.5 type-code-xs text-link-teal hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]",
        className
      )}
    >
      {shortAddress(hash)}
      <MaterialIcon name="open_in_new" size="sm" />
      <span className="sr-only">(otvara Etherscan)</span>
    </a>
  );
}

/** Figma "file" row: description icon, name + meta, trailing slot. */
export function FileRow({
  name,
  meta,
  trailing,
}: {
  name: string;
  meta: string;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="flex w-full items-center gap-3 rounded-md border border-hairline-soft bg-surface-doc px-4 py-3">
      <MaterialIcon name="description" size="sm" className="text-ink" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate type-body-xs text-ink">{name}</span>
        <span className="truncate type-caption-sm text-mute">{meta}</span>
      </div>
      {trailing}
    </div>
  );
}

/** Live status line for pending / success / error feedback after (stubbed) on-chain calls. */
export function ActionStatus({
  state,
  children,
}: {
  state: "pending" | "success" | "error";
  children: React.ReactNode;
}) {
  const icon = state === "pending" ? "progress_activity" : state === "success" ? "check_circle" : "error";
  return (
    <p
      role="status"
      className={cn(
        "flex items-center gap-2 type-caption-sm",
        state === "error" ? "text-accent-red" : "text-body"
      )}
    >
      <MaterialIcon
        name={icon}
        size="sm"
        className={cn(state === "pending" && "animate-spin", state === "success" && "text-accent-green")}
      />
      {children}
    </p>
  );
}

/** Simulated transaction latency for stubbed on-chain calls. */
export function simulateTransaction(ms = 900): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
