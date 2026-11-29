"use server";

import type { Assessor } from "@prisma/client";
import type { z } from "zod";
import type { IssuedAssessorCredential } from "@/lib/assessor-credential";
import {
  approveAssessorApplication,
  getAssessorApplicationDocument,
  getOwnAssessorApplication,
  listAssessorApplications,
  listAssessors,
  recordAssessorRegistration,
  recordAssessorRevocation,
  rejectAssessorApplication,
  submitAssessorApplication,
  type AssessorApplicationView,
  type AssessorView,
  type applicationSchema,
  type approveSchema,
  type rejectSchema,
} from "@/server/assessors";
import { sessionToken } from "@/server/siwe-session";
import { toActionError, type ActionResult } from "./result";

type Application = { application: AssessorApplicationView };

export async function submitAssessorApplicationAction(
  input: z.input<typeof applicationSchema>
): Promise<ActionResult<Application>> {
  try {
    return { ok: true, application: await submitAssessorApplication(await sessionToken(), input) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Super Admin only. */
export async function listAssessorApplicationsAction(): Promise<
  ActionResult<{ applications: AssessorApplicationView[] }>
> {
  try {
    return { ok: true, applications: await listAssessorApplications(await sessionToken()) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Super Admin only: CID + AES key of the encrypted licence document. */
export async function getAssessorApplicationDocumentAction(
  applicationId: string
): Promise<ActionResult<{ licenceCid: string; licenceKey: string }>> {
  try {
    return { ok: true, ...(await getAssessorApplicationDocument(await sessionToken(), applicationId)) };
  } catch (err) {
    return toActionError(err);
  }
}

export async function approveAssessorApplicationAction(
  input: z.input<typeof approveSchema>
): Promise<ActionResult<Application>> {
  try {
    return { ok: true, application: await approveAssessorApplication(await sessionToken(), input) };
  } catch (err) {
    return toActionError(err);
  }
}

export async function rejectAssessorApplicationAction(
  input: z.input<typeof rejectSchema>
): Promise<ActionResult<Application>> {
  try {
    return { ok: true, application: await rejectAssessorApplication(await sessionToken(), input) };
  } catch (err) {
    return toActionError(err);
  }
}

/** The applicant's latest application and, once approved, their Credential. */
export async function getOwnAssessorApplicationAction(): Promise<
  ActionResult<{ application: (AssessorApplicationView & { credential: IssuedAssessorCredential | null }) | null }>
> {
  try {
    return { ok: true, application: await getOwnAssessorApplication(await sessionToken()) };
  } catch (err) {
    return toActionError(err);
  }
}

/** After the Assessor's `register` transaction is mined. */
export async function recordAssessorRegistrationAction(txHash: string): Promise<ActionResult<{ assessor: Assessor }>> {
  try {
    return { ok: true, assessor: await recordAssessorRegistration(await sessionToken(), txHash) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Super Admin only: after the `revokeAssessor` transaction is mined. */
export async function recordAssessorRevocationAction(txHash: string): Promise<ActionResult<{ assessor: Assessor }>> {
  try {
    return { ok: true, assessor: await recordAssessorRevocation(await sessionToken(), txHash) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Super Admin only: Assessors with their on-chain status. */
export async function listAssessorsAction(): Promise<ActionResult<{ assessors: AssessorView[] }>> {
  try {
    return { ok: true, assessors: await listAssessors(await sessionToken()) };
  } catch (err) {
    return toActionError(err);
  }
}
