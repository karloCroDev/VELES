import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Disabled per Figma "Button" (7:75): prefer `aria-disabled` (stays focusable, pair with a tooltip
 * or helper reason) over `disabled`; both render the same muted style. Handlers must still
 * ignore clicks while `aria-disabled`.
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-sans transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)] disabled:pointer-events-none disabled:bg-surface-soft disabled:text-ash aria-disabled:cursor-not-allowed aria-disabled:border-transparent aria-disabled:bg-surface-soft aria-disabled:text-ash aria-disabled:active:bg-surface-soft [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-on-primary font-bold active:bg-primary-pressed border border-transparent",
        primary:
          "bg-primary text-on-primary font-bold active:bg-primary-pressed border border-transparent",
        secondary:
          "bg-surface-soft text-ink font-bold active:bg-hairline-soft border border-hairline",
        tertiary:
          "bg-transparent text-ink font-bold active:bg-surface-soft border border-transparent",
        ghost:
          "bg-transparent text-ink font-bold active:bg-surface-soft border border-transparent",
        outline:
          "bg-surface-card text-ink font-bold border border-hairline active:bg-surface-soft",
        destructive:
          "bg-accent-red text-on-dark font-bold active:opacity-90 border border-transparent",
        link: "bg-transparent text-link-teal font-normal underline-offset-4 focus-visible:underline p-0 h-auto",
      },
      size: {
        default: "h-10 px-4 py-2 text-[14px] leading-[1.5] rounded-[6px]",
        sm: "h-8 px-3.5 py-1.5 text-[13px] font-medium leading-none rounded-[4px]",
        lg: "h-11 px-6 py-2.5 text-[14px] leading-[1.5] rounded-[6px]",
        tertiary: "h-10 px-3 py-2 text-[14px] leading-[1.5] rounded-[6px]",
        pill: "h-10 px-4 py-2 text-[14px] leading-[1.5] rounded-full",
        "pill-sm":
          "h-8 px-3.5 py-1.5 text-[13px] font-medium leading-none rounded-full",
        icon: "h-10 w-10 rounded-[6px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
