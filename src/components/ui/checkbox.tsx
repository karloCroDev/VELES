"use client";

import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { MaterialIcon } from "./material-icon";
import { cn } from "@/lib/utils";

const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root> & {
    /** Error state per Figma "Checkbox" (9:115): 2px accent-red border while unchecked. */
    invalid?: boolean;
  }
>(({ className, invalid, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    aria-invalid={invalid || props["aria-invalid"] || undefined}
    className={cn(
      "peer size-5 shrink-0 rounded-[4px] border-[1.5px] border-mute bg-surface-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)] disabled:cursor-not-allowed disabled:bg-surface-soft disabled:text-ash data-[state=checked]:border-ink data-[state=checked]:bg-ink data-[state=checked]:text-on-dark cursor-pointer",
      invalid && "data-[state=unchecked]:border-2 data-[state=unchecked]:border-accent-red",
      className
    )}
    {...props}
  >
    <CheckboxPrimitive.Indicator
      className={cn("flex items-center justify-center text-current")}
    >
      <MaterialIcon name="check" size="xs" weight={600} />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = CheckboxPrimitive.Root.displayName;

export { Checkbox };
