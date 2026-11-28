import { ZodError } from "zod";

export type ActionResult<T> = ({ ok: true } & T) | { ok: false; status: number; error: string };

/** Maps service errors to a serializable Server Action failure (401/403 keep their status). */
export function toActionError(err: unknown): { ok: false; status: number; error: string } {
  if (err instanceof ZodError) {
    return { ok: false, status: 400, error: err.issues.map((i) => i.message).join("; ") };
  }
  const status = (err as { status?: unknown })?.status;
  return {
    ok: false,
    status: typeof status === "number" ? status : 500,
    error: err instanceof Error ? err.message : "Unexpected error",
  };
}
