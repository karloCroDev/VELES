/**
 * Local admin building blocks composed from the shared UI kit. These cover Figma details the shared
 * components cannot express yet (Material Symbols search icon, Text Input error state with icon,
 * Figma "table" header styling, Tx Link, file row). See the slice report for proposed upstreaming.
 */
import * as React from "react";
import {
  Field,
  fieldHelperId,
  Input,
  SearchInput,
  MaterialIcon,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { cn } from "@/lib/utils";

// Shared Figma components (see src/components/domain).
export { DetailRow, FileRow, TxLink } from "@/components/domain";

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
    <SearchInput
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onClear={() => onChange("")}
      placeholder={placeholder}
      wrapperClassName={cn("sm:w-[280px]", className)}
    />
  );
}

/* ------------------------------------------------------------------ Text field */

/** Labelled text input with helper/error text (shared `Field` + `Input` error state). */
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
  return (
    <Field id={id} label={label} helper={helper} error={error ?? undefined} className={className}>
      <FieldInput
        id={id}
        error={error}
        aria-describedby={error || helper ? fieldHelperId(id) : undefined}
        className={inputClassName}
        {...inputProps}
      />
    </Field>
  );
}

/** Text input with the Figma error state (2px accent-red border + `error` icon). */
export function FieldInput({
  error,
  className,
  ...props
}: React.ComponentProps<"input"> & { error?: string | null }) {
  return <Input invalid={Boolean(error)} wrapperClassName={className} className={error ? undefined : className} {...props} />;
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
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {columns.map((col) => (
            <TableHead
              key={col.key}
              style={col.width ? { width: col.width } : undefined}
              className="px-0 first:pl-4 last:pr-4 [&:not(:first-child)]:pl-3"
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
