"use server";

import { z } from "zod";
import { advanceJobWavesAsParticipant, listAssessorOffers, type AssessorOffer, type WaveState } from "@/server/matcher";
import { sessionToken } from "@/server/siwe-session";
import { toActionError, type ActionResult } from "./result";

/** Job's Client or an invited Assessor only: publishes the next Matcher wave once the current window has elapsed. */
export async function advanceJobWavesAction(onChainJobId: number): Promise<ActionResult<WaveState>> {
  try {
    const id = z.number().int().positive().parse(onChainJobId);
    return { ok: true, ...(await advanceJobWavesAsParticipant(await sessionToken(), id)) };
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
