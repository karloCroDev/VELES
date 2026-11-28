import * as React from "react";
import { cn } from "@/lib/utils";
import { Label } from "./label";

/** id of the helper/error line rendered by `Field`, for the control's `aria-describedby`. */
export function fieldHelperId(id: string): string {
  return `${id}-helper`;
}

export interface FieldProps {
  /** id of the control inside; links the label and helper text. */
  id: string;
  label: React.ReactNode;
  /** Neutral guidance shown in mute below the control. */
  helper?: React.ReactNode;
  /** Actionable error shown in accent-red instead of the helper. */
  error?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/**
 * Label + control + helper text, per Figma "Text Input" (8:33): always a visible label and helper,
 * and in the error state an actionable red message. Give the control `invalid` and
 * `aria-describedby={fieldHelperId(id)}`.
 */
export function Field({ id, label, helper, error, className, children }: FieldProps) {
  const message = error ?? helper;
  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-1", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {message ? (
        <p
          id={fieldHelperId(id)}
          className={cn("type-caption-sm", error ? "text-accent-red" : "text-mute")}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
