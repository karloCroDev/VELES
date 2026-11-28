import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "relative w-full rounded-[6px] px-5 py-4 font-sans text-[16px] font-normal leading-[1.5] text-ink",
  {
    variants: {
      variant: {
        default: "bg-accent-blue-soft border-l-4 border-accent-blue",
        blue: "bg-accent-blue-soft border-l-4 border-accent-blue",
        green: "bg-accent-green-soft border-l-4 border-accent-green",
        red: "bg-accent-red-soft border-l-4 border-accent-red",
        destructive: "bg-accent-red-soft border-l-4 border-accent-red",
        purple: "bg-accent-purple-soft border-l-4 border-accent-purple",
      },
    },
    defaultVariants: {
      variant: "blue",
    },
  }
);

const ALERT_EMOJI: Record<
  NonNullable<VariantProps<typeof alertVariants>["variant"]>,
  string
> = {
  default: "💡",
  blue: "💡",
  green: "✅",
  red: "⚠️",
  destructive: "⚠️",
  purple: "📘",
};

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  hideEmoji?: boolean;
}

const Alert = React.forwardRef<HTMLDivElement, AlertProps>(
  ({ className, variant = "blue", hideEmoji = false, children, ...props }, ref) => {
    const emoji = ALERT_EMOJI[variant ?? "blue"];
    return (
      <div
        ref={ref}
        role="alert"
        className={cn(alertVariants({ variant }), className)}
        {...props}
      >
        <div className="flex items-start gap-2.5">
          {!hideEmoji && (
            <span className="select-none text-[16px] leading-[1.5]" aria-hidden="true">
              {emoji}
            </span>
          )}
          <div className="flex-1">{children}</div>
        </div>
      </div>
    );
  }
);
Alert.displayName = "Alert";

const AlertTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h5
    ref={ref}
    className={cn("inline font-semibold text-ink mr-1.5", className)}
    {...props}
  />
));
AlertTitle.displayName = "AlertTitle";

const AlertDescription = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("inline text-[15px] leading-[1.71] text-ink", className)}
    {...props}
  />
));
AlertDescription.displayName = "AlertDescription";

export { Alert, AlertTitle, AlertDescription, alertVariants };
