import { MaterialIcon } from "@/components/ui";

const ICON_PX = { xs: 14, sm: 16 } as const;

/**
 * MaterialIcon with the glyph size pinned inline. The `material-symbols` package stylesheet sets an
 * unlayered `font-size: 24px` that outranks MaterialIcon's Tailwind `text-[16px]` utility, so
 * without this the glyph overflows its 14/16px box. Drop once MaterialIcon fixes this upstream.
 */
export function LandingIcon({
  name,
  size = "sm",
  className,
}: {
  name: string;
  size?: keyof typeof ICON_PX;
  className?: string;
}) {
  return (
    <MaterialIcon name={name} size={size} className={className} style={{ fontSize: ICON_PX[size] }} />
  );
}
