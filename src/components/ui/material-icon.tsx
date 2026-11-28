import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const materialIconVariants = cva(
  "inline-flex select-none items-center justify-center leading-none shrink-0",
  {
    variants: {
      family: {
        symbols: "material-symbols-outlined",
        classic: "material-icons",
        outlined: "material-icons-outlined",
      },
      size: {
        xs: "text-[14px] size-3.5",
        sm: "text-[16px] size-4",
        md: "text-[20px] size-5",
        lg: "text-[24px] size-6",
        xl: "text-[32px] size-8",
      },
    },
    defaultVariants: {
      family: "symbols",
      size: "md",
    },
  }
);

export interface MaterialIconProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof materialIconVariants> {
  /** Material Icon / Material Symbol ligature name, e.g. "verified_user", "directions_car", "sailing", "gavel" */
  name: string;
  /** Whether to render filled variation (FILL 1) for Material Symbols */
  filled?: boolean;
  /** Weight axis (100–700) for Material Symbols */
  weight?: 100 | 200 | 300 | 400 | 500 | 600 | 700;
}

/**
 * Glyph size in px per `size` variant. Applied inline because the `material-symbols` package
 * stylesheet sets an unlayered `font-size: 24px` that outranks Tailwind's layered `text-[…]`
 * utilities, which would otherwise overflow the 14/16px icon box.
 */
const ICON_FONT_PX = { xs: 14, sm: 16, md: 20, lg: 24, xl: 32 } as const;

const MaterialIcon = React.forwardRef<HTMLSpanElement, MaterialIconProps>(
  (
    {
      name,
      family = "symbols",
      size = "md",
      filled = false,
      weight = 400,
      className,
      style,
      ...props
    },
    ref
  ) => {
    const fontSize = ICON_FONT_PX[size ?? "md"];
    const variationStyle: React.CSSProperties =
      family === "symbols"
        ? {
            fontSize,
            fontVariationSettings: `'FILL' ${filled ? 1 : 0}, 'wght' ${weight}, 'GRAD' 0, 'opsz' 24`,
            ...style,
          }
        : { fontSize, ...style };

    return (
      <span
        ref={ref}
        aria-hidden={props["aria-label"] ? undefined : "true"}
        className={cn(materialIconVariants({ family, size }), className)}
        style={variationStyle}
        {...props}
      >
        {name}
      </span>
    );
  }
);
MaterialIcon.displayName = "MaterialIcon";

export { MaterialIcon, materialIconVariants };
