"use server";

import type { z } from "zod";
import type { JobStatus } from "@/lib/job-market";
import { recordDisputeReason, recordPostedJob, recordSubmittedReport, syncJobStatus, type recordSchema } from "@/server/jobs";
import {
  getAssignedAssessorContact,
  getJobSecrets,
  getReportSecrets,
  listDisputes,
  type AssessorContact,
  type Dispute,
  type JobSecrets,
  type ReportSecrets,
} from "@/server/job-access";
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

/** Assigned Assessor (Super Admin while Disputed): vehicle location and the key for the encrypted description and photos. */
export async function getJobSecretsAction(onChainJobId: number): Promise<ActionResult<{ secrets: JobSecrets }>> {
  try {
    return { ok: true, secrets: await getJobSecrets(await sessionToken(), onChainJobId) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Job's Client only, once Assigned: the Assessor's name, e-mail and phone. */
export async function getAssignedAssessorContactAction(
  onChainJobId: number
): Promise<ActionResult<{ contact: AssessorContact }>> {
  try {
    return { ok: true, contact: await getAssignedAssessorContact(await sessionToken(), onChainJobId) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Called by the Assessor after the `submitReport` receipt: stores the Assessment Report key. */
export async function recordSubmittedReportAction(
  onChainJobId: number,
  txHash: string,
  reportKey: string
): Promise<ActionResult<{ job: { onChainJobId: number; status: JobStatus } }>> {
  try {
    return { ok: true, job: await recordSubmittedReport(await sessionToken(), onChainJobId, txHash, reportKey) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Job's Client once the report is submitted (Super Admin while Disputed): Assessment Report CID and key. */
export async function getReportSecretsAction(onChainJobId: number): Promise<ActionResult<{ report: ReportSecrets }>> {
  try {
    return { ok: true, report: await getReportSecrets(await sessionToken(), onChainJobId) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Job's Client only, after the `openDispute` receipt: stores the off-chain dispute reason. */
export async function recordDisputeReasonAction(
  onChainJobId: number,
  reason: string
): Promise<ActionResult<{ dispute: { onChainJobId: number; disputeReason: string } }>> {
  try {
    return { ok: true, dispute: await recordDisputeReason(await sessionToken(), onChainJobId, reason) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Super Admin only: Disputed Jobs with Client, Assessor, escrow, reason and CIDs. */
export async function listDisputesAction(): Promise<ActionResult<{ disputes: Dispute[] }>> {
  try {
    return { ok: true, disputes: await listDisputes(await sessionToken()) };
  } catch (err) {
    return toActionError(err);
  }
}
