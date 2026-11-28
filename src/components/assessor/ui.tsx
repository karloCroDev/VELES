"use client";

/**
 * Local Assessor building blocks for Figma components that have no shared equivalent yet:
 * Step (29:296), Tx Link (29:362), detail rows, file rows, PDF dropzone, Text Input with
 * error state (8:33), Checkbox row (9:115) and the 36px Search Input (8:68).
 */
import * as React from "react";
import { Checkbox, Input, Label, MaterialIcon } from "@/components/ui";
import { cn } from "@/lib/utils";
import { SEPOLIA_TX_URL } from "./data";

/* ------------------------------------------------------------------ Step / Stepper */

export type StepState = "done" | "current" | "upcoming";

export interface StepItem {
  title: string;
  description: string;
  state: StepState;
}

/** Figma "Step" (29:296): Done = green check, Current = ink, Upcoming = outlined. */
export function Step({ index, title, description, state }: StepItem & { index: number }) {
  return (
    <li className="flex w-full items-start gap-3" aria-current={state === "current" ? "step" : undefined}>
      <span
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full type-caption-xs",
          state === "done" && "bg-accent-green text-on-dark",
          state === "current" && "bg-ink text-canvas",
          state === "upcoming" && "border border-hairline bg-surface-card text-mute"
        )}
      >
        {state === "done" ? <MaterialIcon name="check" size="xs" aria-label="Završeno" /> : index}
      </span>
      <div className={cn("flex min-w-0 flex-1 flex-col", state === "upcoming" && "text-mute")}>
        <p className={cn("type-body-xs", state !== "upcoming" && "text-ink")}>{title}</p>
        <p className={cn("type-caption-sm", state !== "upcoming" && "text-mute")}>{description}</p>
      </div>
    </li>
  );
}

export function Stepper({ steps, className }: { steps: StepItem[]; className?: string }) {
  return (
    <ol className={cn("flex w-full flex-col gap-3", className)}>
      {steps.map((step, i) => (
        <Step key={step.title} index={i + 1} {...step} />
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ Detail row */

/** Label (body) left, value (ink) right — Figma "row: …" frames. */
export function DetailRow({
  label,
  value,
  strong,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex w-full flex-wrap items-start gap-x-2 gap-y-0.5 type-body-xs">
      <dt className="min-w-0 flex-1 text-body">{label}</dt>
      <dd className={cn("text-right text-ink", strong && "type-body-sm-strong")}>{value}</dd>
    </div>
  );
}

export function Divider() {
  return <div aria-hidden className="h-px w-full bg-hairline-soft" />;
}

/* ------------------------------------------------------------------ Tx Link */

/** Figma "Tx Link" (29:362): mono hash in link-teal + open_in_new. */
export function TxLink({ hash, className }: { hash: string; className?: string }) {
  return (
    <a
      href={`${SEPOLIA_TX_URL}${encodeURIComponent(hash)}`}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "inline-flex items-center gap-1 py-0.5 type-code-xs text-link-teal underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none",
        className
      )}
    >
      {hash}
      <MaterialIcon name="open_in_new" size="sm" />
      <span className="sr-only">(otvara Sepolia Etherscan)</span>
    </a>
  );
}

/* ------------------------------------------------------------------ File row */

/** Figma "file" row: description icon, name + meta, optional remove (close) button. */
export function FileRow({
  name,
  meta,
  onRemove,
  className,
}: {
  name: string;
  meta: React.ReactNode;
  onRemove?: () => void;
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
        <p className="truncate type-body-xs text-ink">{name}</p>
        <p className="type-caption-sm text-mute">{meta}</p>
      </div>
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

/* ------------------------------------------------------------------ Dropzone */

/**
 * Figma "dropzone": dashed hairline box with upload icon, title and hint. Error variant uses a
 * dashed accent-red border, the `error` icon and red guidance (Prijava greške 55:2609).
 */
export function Dropzone({
  id,
  title,
  hint,
  error,
  errorTitle,
  accept = "application/pdf,.pdf",
  onFile,
  disabled,
}: {
  id: string;
  title: string;
  hint: string;
  error?: string | null;
  errorTitle?: string;
  accept?: string;
  onFile: (file: File) => void;
  disabled?: boolean;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const hintId = `${id}-hint`;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file && !disabled) onFile(file);
      }}
      className={cn(
        "relative flex w-full flex-col items-center gap-1 rounded-md border border-dashed bg-surface-doc p-6 text-center",
        error ? "border-accent-red" : "border-hairline",
        dragging && "border-accent-blue bg-accent-blue-soft",
        "focus-within:ring-2 focus-within:ring-[rgba(59,130,246,0.5)]"
      )}
    >
      <MaterialIcon
        name={error ? "error" : "upload"}
        size="sm"
        className={error ? "text-accent-red" : "text-ink"}
      />
      <label htmlFor={id} className="cursor-pointer type-body-xs text-ink">
        {error && errorTitle ? errorTitle : title}
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={disabled}
          aria-describedby={hintId}
          aria-invalid={Boolean(error) || undefined}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
            e.target.value = "";
          }}
        />
      </label>
      <p id={hintId} className={cn("type-caption-sm", error ? "text-accent-red" : "text-mute")}>
        {error ?? hint}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ Text field */

/**
 * Figma "Text Input" (8:33) with label + helper. Error: 2px accent-red border, `error` icon
 * (never colour alone) and red, actionable helper text.
 */
export function TextField({
  id,
  label,
  helper,
  error,
  trailingIcon,
  className,
  ...inputProps
}: Omit<React.ComponentProps<"input">, "id"> & {
  id: string;
  label: string;
  helper?: React.ReactNode;
  error?: string;
  trailingIcon?: string;
}) {
  const helperId = `${id}-helper`;
  const icon = error ? "error" : trailingIcon;
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col gap-1", className)}>
      <Label htmlFor={id} className="font-medium">
        {label}
      </Label>
      <div className="relative w-full">
        <Input
          id={id}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={helper || error ? helperId : undefined}
          className={cn(
            icon && "pr-9",
            error && "border-2 border-accent-red focus-visible:border-accent-red",
            inputProps.readOnly && "focus-visible:border focus-visible:border-hairline"
          )}
          {...inputProps}
        />
        {icon ? (
          <MaterialIcon
            name={icon}
            size="sm"
            className={cn(
              "pointer-events-none absolute right-3 top-1/2 -translate-y-1/2",
              error ? "text-accent-red" : "text-mute"
            )}
          />
        ) : null}
      </div>
      {error || helper ? (
        <p id={helperId} className={cn("type-caption-sm", error ? "text-accent-red" : "text-mute")}>
          {error ?? helper}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Checkbox row */

/**
 * Figma "Checkbox" (9:115) with label + description: 20px box, 1.5px mute border, ink fill when
 * checked. Error: 2px accent-red border and red description prefixed with the `error` icon.
 */
export function CheckboxRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  error,
  readOnly,
  className,
}: {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  error?: boolean;
  readOnly?: boolean;
  className?: string;
}) {
  const descId = `${id}-desc`;
  return (
    <div className={cn("flex items-start gap-2 rounded-md px-3 py-2", className)}>
      <span className="flex h-6 w-5 shrink-0 items-center justify-center">
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={readOnly ? undefined : (v) => onCheckedChange?.(v === true)}
          aria-readonly={readOnly || undefined}
          aria-invalid={error || undefined}
          aria-describedby={description ? descId : undefined}
          className={cn(
            "size-5 border-[1.5px] border-mute",
            error && !checked && "border-2 border-accent-red",
            readOnly && "cursor-default"
          )}
        />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <label htmlFor={id} className={cn("type-body-md text-ink", !readOnly && "cursor-pointer")}>
          {label}
        </label>
        {description ? (
          <p
            id={descId}
            className={cn(
              "flex items-center gap-1 type-body-xs",
              error && !checked ? "text-accent-red" : "text-mute"
            )}
          >
            {error && !checked ? <MaterialIcon name="error" size="sm" /> : null}
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Search input */

/** Figma "Search Input" (8:68): 36px, leading `search` symbol in mute, optional clear. */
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
    <div className={cn("relative flex w-full items-center lg:w-[280px]", className)}>
      <MaterialIcon name="search" size="sm" className="pointer-events-none absolute left-3 text-mute" />
      <Input
        type="search"
        aria-label={label}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label="Očisti pretragu"
          onClick={() => onChange("")}
          className="absolute right-2 flex size-6 cursor-pointer items-center justify-center rounded-sm text-mute"
        >
          <MaterialIcon name="close" size="sm" />
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Secret box */

/** Figma "secret": soft mono row with lock icon (Tajna procjenitelja card). */
export function SecretBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex w-full items-center gap-2 rounded-sm bg-surface-soft px-3 py-2">
      <p className="min-w-0 flex-1 truncate type-code-xs text-ink">{children}</p>
      <MaterialIcon name="lock" size="sm" className="text-ink" />
    </div>
  );
}

/* ------------------------------------------------------------------ Download helper */

export function downloadTextFile(fileName: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
