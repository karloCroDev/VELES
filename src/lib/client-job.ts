/**
 * Client Job view model shared by the Client screens and the server (`src/server/jobs.ts`):
 * display types, the escrow split and the timeline built from `JobMarket` events.
 */
import { TERMINAL_STATUSES, type JobStatus as OnChainJobStatus } from "@/lib/job-market";

export type JobStatus =
  | "Otvoren"
  | "Dodijeljen"
  | "Izvještaj predan"
  | "Završen"
  | "U sporu"
  | "Otkazan"
  | "Istekao";

export type StepState = "done" | "current" | "upcoming";

export interface TimelineStep {
  title: string;
  description: string;
  state: StepState;
}

export interface JobTransaction {
  /** JobMarket contract function name. */
  method:
    | "postJob"
    | "acceptJob"
    | "submitReport"
    | "confirmJob"
    | "claimAutoRelease"
    | "openDispute"
    | "resolveDispute"
    | "reclaimMissed"
    | "cancelJob"
    | "expireJob";
  txHash: `0x${string}`;
}

export interface JobAssessor {
  name: string;
  initials: string;
  qualification: string;
  email: string;
  phone: string;
  reputation?: string;
}

export interface AssessmentReportFile {
  fileName: string;
  meta: string;
  txHash?: `0x${string}`;
  /** Hours left for the Client to confirm or open a dispute (72 h window). Demo fixtures only. */
  hoursToDecide?: number;
  /** On-chain `reportSubmittedAt` (unix seconds); the decision window runs from here. */
  submittedAt?: number;
}

/** `JobCompleted` amounts in mEURC. */
export interface JobSettlement {
  assessorPayout: number;
  fee: number;
  clientRefund: number;
}

/** A `JobMarket` event for the Job, in chain order. `completed` carries the function that emitted it. */
export type ClientJobEvent =
  | { kind: "posted" | "accepted" | "reportSubmitted" | "disputed" | "reopened" | "cancelled" | "expired"; txHash: `0x${string}` }
  | ({ kind: "completed"; txHash: `0x${string}`; method: "confirmJob" | "claimAutoRelease" | "resolveDispute" } & JobSettlement);

export interface ClientJob {
  id: string;
  categoryLabel: string;
  icon: string;
  city: string;
  status: JobStatus;
  /** Public damage summary shown to every Assessor. */
  publicSummary: string;
  /** Private description, visible to the assigned Assessor only. */
  detailedDescription: string;
  /** Short summary used by the Job Card. */
  cardSummary: string;
  cardMeta: string;
  cardAction: string;
  escrowMeurc: number;
  postedAt: string;
  location: string;
  photoCount: number;
  assessor?: JobAssessor;
  report?: AssessmentReportFile;
  /** Latest published Matcher wave (0 = none yet). */
  wave?: number;
  /** `JobMarket` accept deadline (unix seconds); `expireJob` is allowed from then on. */
  acceptDeadline?: number;
  /** `JobMarket` report deadline (unix seconds) of an Assigned Job; `reclaimMissed` is allowed from then on. */
  reportDeadline?: number;
  /** On-chain `JobMarket.feeBps` for the payout preview. */
  feeBps?: number;
  /** On-chain `JobMarket.autoReleaseWindow` (seconds) for the report decision countdown. */
  autoReleaseWindow?: number;
  /** Final split once the Job is Completed. */
  settlement?: JobSettlement;
  timeline: TimelineStep[];
  transactions: JobTransaction[];
}

/** Croatian label of each on-chain `JobStatus`. */
export const CLIENT_JOB_STATUS: Record<OnChainJobStatus, JobStatus> = {
  OPEN: "Otvoren",
  ASSIGNED: "Dodijeljen",
  REPORT_SUBMITTED: "Izvještaj predan",
  COMPLETED: "Završen",
  CANCELLED: "Otkazan",
  EXPIRED: "Istekao",
  DISPUTED: "U sporu",
};

/** `JobMarket.feeBps` at deployment (10 %); only a fallback until the on-chain value is read. */
export const PLATFORM_FEE_BPS = 1_000;

/** Split a Job's escrowed mEURC into the Assessor payout and the platform fee at the on-chain `feeBps`. */
export function splitEscrow(escrowMeurc: number, feeBps: number): { assessor: number; fee: number } {
  const fee = Math.round((escrowMeurc * feeBps) / 10_000 * 1e6) / 1e6;
  return { assessor: Math.round((escrowMeurc - fee) * 1e6) / 1e6, fee };
}

/** Croatian number formatting for mEURC amounts ("1.240 mEURC"). */
export function formatMeurc(amount: number): string {
  return `${new Intl.NumberFormat("hr-HR", { maximumFractionDigits: 2 }).format(amount)} mEURC`;
}

function settlementLine({ assessorPayout, fee, clientRefund }: JobSettlement): string {
  const line = `${formatMeurc(assessorPayout)} procjenitelju · ${formatMeurc(fee)} naknada`;
  return clientRefund > 0 ? `${line} · ${formatMeurc(clientRefund)} vraćeno vama` : line;
}

const COMPLETED_TITLE = {
  confirmJob: "Potvrđeno i isplaćeno",
  claimAutoRelease: "Automatska isplata",
  resolveDispute: "Spor riješen",
} as const;

const AWAITING_REPORT = { title: "Izvještaj predan", description: "Procjenitelj predaje šifrirani PDF" };

/** Steps still ahead of a non-final Job; `payout` stands for the "Isplata" step. */
const UPCOMING: Partial<Record<OnChainJobStatus, ({ title: string; description: string } | "payout")[]>> = {
  OPEN: [{ title: "Dodijeljeno", description: "Prvi procjenitelj koji prihvati dobiva posao" }, AWAITING_REPORT, "payout"],
  ASSIGNED: [AWAITING_REPORT, "payout"],
  REPORT_SUBMITTED: ["payout"],
  DISPUTED: [{ title: "Odluka super admina", description: "Escrow se dijeli između procjenitelja i vas" }],
};

/**
 * "Tijek posla" steps, "Transakcije" rows and the final split of a Job, from its on-chain status,
 * `JobMarket` events and `feeBps`.
 */
export function clientJobProgress(
  status: OnChainJobStatus,
  escrowMeurc: number,
  feeBps: number,
  events: ClientJobEvent[]
): { timeline: TimelineStep[]; transactions: JobTransaction[]; settlement?: JobSettlement } {
  const escrow = formatMeurc(escrowMeurc);
  const timeline: TimelineStep[] = [];
  const transactions: JobTransaction[] = [];
  let settlement: JobSettlement | undefined;
  let assigned = false;
  const step = (title: string, description: string, method: JobTransaction["method"], txHash: `0x${string}`) => {
    timeline.push({ title, description, state: "done" });
    transactions.push({ method, txHash });
  };

  for (const event of events) {
    switch (event.kind) {
      case "posted":
        step("Objavljeno", `${escrow} zaključano u escrowu`, "postJob", event.txHash);
        break;
      case "accepted":
        assigned = true;
        step("Dodijeljeno", "Procjenitelj je prihvatio posao", "acceptJob", event.txHash);
        break;
      case "reportSubmitted":
        step("Izvještaj predan", "Šifrirani PDF je na IPFS-u", "submitReport", event.txHash);
        break;
      case "disputed":
        step("Spor otvoren", "Super admin pregledava izvještaj", "openDispute", event.txHash);
        break;
      case "reopened":
        assigned = false;
        step(
          "Ponovno otvoreno",
          "Procjenitelj nije predao izvještaj na vrijeme. Traženje kreće od vala 1.",
          "reclaimMissed",
          event.txHash
        );
        break;
      case "cancelled":
        // `reclaimMissed(jobId, false)` also emits JobCancelled, after an acceptJob.
        if (assigned) step("Povrat", `Izvještaj nije predan na vrijeme. ${escrow} vraćeno vama.`, "reclaimMissed", event.txHash);
        else step("Otkazano", `${escrow} vraćeno vama`, "cancelJob", event.txHash);
        break;
      case "expired":
        step("Isteklo", `Nitko nije prihvatio. ${escrow} vraćeno vama.`, "expireJob", event.txHash);
        break;
      case "completed": {
        const { assessorPayout, fee, clientRefund } = event;
        settlement = { assessorPayout, fee, clientRefund };
        step(COMPLETED_TITLE[event.method], settlementLine(settlement), event.method, event.txHash);
        break;
      }
    }
  }

  if (!TERMINAL_STATUSES.includes(status)) {
    if (timeline.length) timeline[timeline.length - 1].state = "current";
    const { assessor, fee } = splitEscrow(escrowMeurc, feeBps);
    const payout = { title: "Isplata", description: settlementLine({ assessorPayout: assessor, fee, clientRefund: 0 }) };
    for (const next of UPCOMING[status] ?? []) timeline.push({ ...(next === "payout" ? payout : next), state: "upcoming" });
  }
  return { timeline, transactions, settlement };
}
