import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center font-sans transition-colors focus:outline-none focus:ring-2 focus:ring-[rgba(59,130,246,0.5)]",
  {
    variants: {
      variant: {
        default:
          "rounded-full bg-accent-blue-soft px-2 py-0.5 text-[12px] font-semibold uppercase leading-[1.33] text-link-blue",
        promo:
          "rounded-full bg-accent-blue-soft px-2 py-0.5 text-[12px] font-semibold uppercase leading-[1.33] text-link-blue",
        uppercase:
          "rounded-none bg-transparent p-0 text-[12px] font-bold uppercase leading-[1.33] text-body",
        secondary:
          "rounded-full bg-surface-soft px-2.5 py-0.5 text-[12px] font-semibold uppercase leading-[1.33] text-ink",
        success:
          "rounded-full bg-accent-green-soft px-2 py-0.5 text-[12px] font-semibold uppercase leading-[1.33] text-accent-green",
        destructive:
          "rounded-full bg-accent-red-soft px-2 py-0.5 text-[12px] font-semibold uppercase leading-[1.33] text-accent-red",
        purple:
          "rounded-full bg-accent-purple-soft px-2 py-0.5 text-[12px] font-semibold uppercase leading-[1.33] text-accent-purple",
        outline:
          "rounded-full border border-hairline bg-surface-card px-2.5 py-0.5 text-[12px] font-semibold uppercase leading-[1.33] text-ink",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
