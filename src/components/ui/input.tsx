import * as React from "react";
import { cn } from "@/lib/utils";
import { MaterialIcon } from "./material-icon";

/** Shared Figma "Text Input" (8:33) control styles: 36px, hairline border, body/md text. */
export const inputBaseClass =
  "flex h-9 w-full rounded-[6px] border border-hairline bg-surface-card px-3 py-2 font-sans text-[16px] font-normal leading-[1.5] text-ink placeholder:text-mute focus-visible:border-2 focus-visible:border-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)] disabled:cursor-not-allowed disabled:bg-surface-soft disabled:text-ash";

/** Figma error state: 2px accent-red border that stays red while focused. */
export const inputInvalidClass =
  "border-2 border-accent-red focus-visible:border-accent-red";

export interface InputProps extends React.ComponentProps<"input"> {
  /**
   * Error state per Figma: 2px accent-red border, an `error` icon inside the field (never colour
   * alone) and `aria-invalid`. Pair with actionable helper text (see `Field`).
   */
  invalid?: boolean;
  /** Decorative Material Symbol at the right edge; replaced by `error` when `invalid`. */
  trailingIcon?: string;
  /** Classes for the wrapper rendered when an icon is shown. */
  wrapperClassName?: string;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, invalid, trailingIcon, wrapperClassName, ...props }, ref) => {
    const icon = invalid ? "error" : trailingIcon;
    const input = (
      <input
        type={type}
        aria-invalid={invalid || props["aria-invalid"] || undefined}
        className={cn(inputBaseClass, invalid && inputInvalidClass, icon && "pr-9", className)}
        ref={ref}
        {...props}
      />
    );
    if (!icon) return input;
    return (
      <div className={cn("relative w-full", wrapperClassName)}>
        {input}
        <MaterialIcon
          name={icon}
          size="sm"
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-mute"
        />
      </div>
    );
  }
);
Input.displayName = "Input";

export interface SearchInputProps extends React.ComponentProps<"input"> {
  /** When set and the field has a value, shows the Figma clear icon (`close`) that calls this. */
  onClear?: () => void;
  /** Classes for the outer wrapper (width, responsive sizing). */
  wrapperClassName?: string;
}

/**
 * Figma "Search Input" (8:68): 36px field with a leading Material `search` icon in mute and an
 * optional clear icon when populated.
 */
const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  ({ className, wrapperClassName, onClear, value, ...props }, ref) => {
    const showClear = Boolean(onClear) && value !== undefined && String(value) !== "";
    return (
      <div className={cn("relative flex w-full items-center", wrapperClassName)}>
        <MaterialIcon
          name="search"
          size="sm"
          className="pointer-events-none absolute left-3 text-mute"
        />
        <Input
          ref={ref}
          type="search"
          value={value}
          className={cn("pl-9 [&::-webkit-search-cancel-button]:hidden", onClear && "pr-9", className)}
          {...props}
        />
        {showClear ? (
          <button
            type="button"
            aria-label="Očisti pretragu"
            onClick={onClear}
            className="absolute right-2 flex size-6 cursor-pointer items-center justify-center rounded-sm text-mute focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]"
          >
            <MaterialIcon name="close" size="sm" />
          </button>
        ) : null}
      </div>
    );
  }
);
SearchInput.displayName = "SearchInput";

export { Input, SearchInput };
