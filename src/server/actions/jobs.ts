"use server";

import type { z } from "zod";
import type { JobStatus } from "@/lib/job-market";
import { recordPostedJob, syncJobStatus, type recordSchema } from "@/server/jobs";
import { sessionToken } from "@/server/siwe-session";
import { toActionError, type ActionResult } from "./result";

/** Called by the Client after the `postJob` receipt: stores location and the description key. */
export async function recordPostedJobAction(
  input: z.input<typeof recordSchema>
): Promise<ActionResult<{ job: { onChainJobId: number; status: string; price: string } }>> {
  try {
    return { ok: true, job: await recordPostedJob(await sessionToken(), input) };
  } catch (err) {
    return toActionError(err);
  }
}

export async function syncJobStatusAction(onChainJobId: number): Promise<ActionResult<{ status: JobStatus }>> {
  try {
    return { ok: true, status: await syncJobStatus(await sessionToken(), onChainJobId) };
  } catch (err) {
    return toActionError(err);
  }
}
