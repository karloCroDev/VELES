import * as React from "react";
import { cn } from "@/lib/utils";

export interface TextareaProps extends React.ComponentProps<"textarea"> {
  /** Error state per Figma: 2px accent-red border and `aria-invalid`. */
  invalid?: boolean;
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, invalid, ...props }, ref) => {
    return (
      <textarea
        aria-invalid={invalid || props["aria-invalid"] || undefined}
        className={cn(
          "flex min-h-[88px] w-full rounded-[6px] border border-hairline bg-surface-card px-3 py-2 font-sans text-[16px] font-normal leading-[1.5] text-ink placeholder:text-mute focus-visible:border-2 focus-visible:border-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)] disabled:cursor-not-allowed disabled:bg-surface-soft disabled:text-ash",
          invalid && "border-2 border-accent-red focus-visible:border-accent-red",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
