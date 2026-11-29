"use server";

import { z } from "zod";
import { advanceJobWaves, listAssessorOffers, type AssessorOffer, type WaveState } from "@/server/matcher";
import { requireAuthSession, sessionToken } from "@/server/siwe-session";
import { toActionError, type ActionResult } from "./result";

/** Called by Job / offers pages: publishes the next Matcher wave once the current window has elapsed. */
export async function advanceJobWavesAction(onChainJobId: number): Promise<ActionResult<WaveState>> {
  try {
    await requireAuthSession(await sessionToken());
    return { ok: true, ...(await advanceJobWaves(z.number().int().positive().parse(onChainJobId))) };
  } catch (err) {
    return toActionError(err);
  }
}

/** The session Assessor's open offers with `acceptJob` Merkle proofs. */
export async function listAssessorOffersAction(): Promise<ActionResult<{ offers: AssessorOffer[] }>> {
  try {
    return { ok: true, offers: await listAssessorOffers(await sessionToken()) };
  } catch (err) {
    return toActionError(err);
  }
}
