"use server";

import { cookies } from "next/headers";
import type { JobStatus } from "@/lib/job-market";
import { recordPostedJob, syncJobStatus } from "@/server/jobs";
import { SESSION_COOKIE_NAME } from "@/server/siwe-session";
import { toActionError, type ActionResult } from "./result";

async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE_NAME)?.value ?? null;
}

/** Called by the Client after the `postJob` receipt: stores location and the description key. */
export async function recordPostedJobAction(input: {
  txHash: `0x${string}`;
  location: string;
  descriptionKey: string;
}): Promise<ActionResult<{ job: { onChainJobId: number; status: string; price: string } }>> {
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
