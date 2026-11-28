import { cn } from "@/lib/utils";

/** Veles mark (Figma "Logo", 72:3104): primary yellow V-horns on ink, 28px in app chrome. */
export function VelesLogo({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/veles-logo.svg"
      alt=""
      width={28}
      height={28}
      className={cn("block size-7 shrink-0", className)}
    />
  );
}

export function VelesBrand({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <VelesLogo />
      <span className="type-body-sm-strong text-ink">Veles</span>
    </span>
  );
}
