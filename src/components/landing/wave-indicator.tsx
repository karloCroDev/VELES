import { cn } from "@/lib/utils";

/** Matcher waves per PRD D14: 20 km → 50 km → cijela HR. */
export const MATCHER_WAVES = [
  { label: "Val 1", radius: "do 20 km" },
  { label: "Val 2", radius: "do 50 km" },
  { label: "Val 3", radius: "cijela HR" },
] as const;

/**
 * Figma "Wave Indicator" (29:351): current wave is ink, past waves stone, future hairline-soft.
 * `currentWave` is 1-based.
 */
export function WaveIndicator({
  currentWave,
  note,
  className,
}: {
  currentWave: 1 | 2 | 3;
  note?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex w-full flex-col gap-2", className)}>
      <ol className="flex w-full items-start gap-2">
        {MATCHER_WAVES.map((wave, index) => {
          const position = index + 1;
          const state =
            position < currentWave ? "past" : position === currentWave ? "current" : "future";
          return (
            <li
              key={wave.label}
              aria-current={state === "current" ? "step" : undefined}
              className="flex min-w-0 flex-1 flex-col gap-1"
            >
              <span
                aria-hidden
                className={cn(
                  "h-1 w-full rounded-full",
                  state === "past" && "bg-stone",
                  state === "current" && "bg-ink",
                  state === "future" && "bg-hairline-soft"
                )}
              />
              <span className="flex flex-wrap gap-x-1 type-caption-sm text-mute">
                <span className={cn(state === "current" && "text-ink")}>{wave.label}</span>
                <span>{wave.radius}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {note ? <p className="type-caption-sm text-body">{note}</p> : null}
    </div>
  );
}
