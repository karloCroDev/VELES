/**
 * Demo fixtures and pure helpers for the Client (Klijent) screens.
 *
 * TODO(backend): replace these fixtures with Prisma/on-chain reads once the Job,
 * Credential and Assessment Report APIs exist. Shapes follow GLOSSARY.md naming.
 */
import { AUTO_RELEASE_WINDOW_SECONDS } from "@/lib/job-market";
import type { OwnershipCredentialData } from "@/lib/ownership-credential";

export type JobStatus =
  | "Otvoren"
  | "Dodijeljen"
  | "Izvještaj predan"
  | "Završen"
  | "U sporu"
  | "Otkazan"
  | "Istekao";

/** Client-side Job grouping used by the "Moji poslovi" tabs and group titles. */
export type ClientJobGroup = "action" | "active" | "finished";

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
  txHash: `0x${string}`;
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
  /** Final split once the Job is Completed. */
  settlement?: JobSettlement;
  timeline: TimelineStep[];
  transactions: JobTransaction[];
}

export type CredentialStatus = "Valjan" | "Ističe uskoro" | "Istekao";

export interface OwnershipCredential {
  id: string;
  categoryLabel: string;
  /** Registry category code, e.g. "M1". */
  categoryCode: string;
  icon: string;
  issuedAt: string;
  validUntil: string;
  commitment: string;
  usedInJobs: number;
  status: CredentialStatus;
  footerNote: string;
  /** Short descriptor shown in the Job posting select. */
  selectLabel: string;
  /** Assessment price in mEURC for this asset category. */
  assessmentPriceMeurc: number;
  /** Registry-signed Credential; present only for real (non-demo) Credentials, required to post a Job. */
  data?: OwnershipCredentialData;
}

export type AssessmentReportStatus = "Na čekanju" | "Završen" | "U sporu";

export interface ClientAssessmentReport {
  id: string;
  jobId: string;
  fileName: string;
  categoryLabel: string;
  icon: string;
  assessorName: string;
  submittedAt: string;
  sizeLabel: string;
  status: AssessmentReportStatus;
  txHash: `0x${string}`;
}

export interface ClientNotification {
  id: string;
  icon: string;
  title: string;
  body: string;
  time: string;
  unread: boolean;
  href?: string;
}

/* ------------------------------------------------------------------ Jobs */

const IVANA: JobAssessor = {
  name: "Ivana Horvat",
  initials: "IH",
  qualification: "Osobni automobili · teretna vozila · certifikat do 30. 6. 2027.",
  email: "ivana.horvat@primjer.hr",
  phone: "+385 91 555 0142",
  reputation: "24 završena · 0 sporova · 1 propušten",
};

const MARKO: JobAssessor = {
  name: "Marko Babić",
  initials: "MB",
  qualification: "Teretna vozila · autobusi · certifikat do 15. 3. 2027.",
  email: "marko.babic@primjer.hr",
  phone: "+385 98 210 7731",
  reputation: "11 završenih · 1 spor · 0 propuštenih",
};

export const CLIENT_JOBS: ClientJob[] = [
  {
    id: "1042",
    categoryLabel: "Osobni automobil",
    icon: "directions_car",
    city: "Zagreb",
    status: "Izvještaj predan",
    publicSummary: "Sudar na raskrižju, prednji dio",
    detailedDescription:
      "Udarac u prednji lijevi dio pri skretanju. Oštećeni su branik, lijevi far i maska hladnjaka. Vozilo je u voznom stanju.",
    cardSummary: "Sudar na raskrižju, oštećen prednji branik i lijevi far.",
    cardMeta: "100 mEURC · Ivana Horvat",
    cardAction: "Pregledaj izvještaj",
    escrowMeurc: 100,
    postedAt: "28. 11. 2026. u 9:12",
    location: "Zagreb, Ilica 242",
    photoCount: 4,
    assessor: IVANA,
    report: {
      fileName: "Izvjestaj_procjene_1042.pdf",
      meta: "2,4 MB · predano 28. 11. u 11:40",
      txHash: "0x5c3e7d1a4b2f9e60c8a1d3f5b7e9a0c2d4f6a91b",
      hoursToDecide: 47,
    },
    timeline: [
      { title: "Objavljeno", description: "100 mEURC zaključano u escrowu · 9:12", state: "done" },
      { title: "Val 1 · do 20 km", description: "2 procjenitelja obaviještena e-mailom", state: "done" },
      { title: "Dodijeljeno", description: "Ivana Horvat prva je prihvatila · 9:16", state: "done" },
      { title: "Izvještaj predan", description: "11:40 · čeka vašu potvrdu", state: "current" },
      { title: "Isplata", description: "90 mEURC procjenitelju · 10 mEURC naknada", state: "upcoming" },
    ],
    transactions: [
      { method: "postJob", txHash: "0x8a1f3b5c7d9e0f1a2b3c4d5e6f708192a3b4c42e" },
      { method: "acceptJob", txHash: "0x2d77a9b1c3d5e7f9a0b2c4d6e8f0a1b3c5d701fa" },
      { method: "submitReport", txHash: "0x5c3e7d1a4b2f9e60c8a1d3f5b7e9a0c2d4f6a91b" },
    ],
  },
  {
    id: "1045",
    categoryLabel: "Brodica",
    icon: "directions_boat",
    city: "Split",
    status: "Otvoren",
    publicSummary: "Udar u gat, trup s lijeve strane",
    detailedDescription:
      "Pri pristajanju brodica je udarila u gat. Ogrebotine i manja napuklina gelcoata na lijevoj strani trupa, iznad vodne linije.",
    cardSummary: "Udar u gat, ogrebotine na trupu s lijeve strane.",
    cardMeta: "300 mEURC · val 2 · do 50 km",
    cardAction: "Prati posao",
    escrowMeurc: 300,
    postedAt: "28. 11. 2026. u 8:05",
    location: "Split, Gat sv. Duje",
    photoCount: 3,
    timeline: [
      { title: "Objavljeno", description: "300 mEURC zaključano u escrowu · 8:05", state: "done" },
      { title: "Val 1 · do 20 km", description: "Nitko nije prihvatio u 10 min", state: "done" },
      { title: "Val 2 · do 50 km", description: "4 procjenitelja obaviještena e-mailom", state: "current" },
      { title: "Dodijeljeno", description: "Čeka prvog procjenitelja", state: "upcoming" },
      { title: "Izvještaj predan", description: "Procjenitelj ima 72 h nakon dodjele", state: "upcoming" },
    ],
    transactions: [{ method: "postJob", txHash: "0x41c09e7f2a8b6d5c3e1f0a9b8c7d6e5f4a3b2c1d" }],
  },
  {
    id: "1044",
    categoryLabel: "Teretno vozilo",
    icon: "local_shipping",
    city: "Rijeka",
    status: "Dodijeljen",
    publicSummary: "Oštećen sanduk nakon utovara",
    detailedDescription:
      "Viličar je pri utovaru udario u desnu stranicu sanduka. Stranica je savijena, a bočna rasvjeta ne radi.",
    cardSummary: "Oštećena stranica sanduka nakon utovara.",
    cardMeta: "200 mEURC · Marko Babić",
    cardAction: "Kontaktiraj",
    escrowMeurc: 200,
    postedAt: "27. 11. 2026. u 14:30",
    location: "Rijeka, Riječka luka",
    photoCount: 2,
    assessor: MARKO,
    timeline: [
      { title: "Objavljeno", description: "200 mEURC zaključano u escrowu · 14:30", state: "done" },
      { title: "Val 1 · do 20 km", description: "3 procjenitelja obaviještena e-mailom", state: "done" },
      { title: "Dodijeljeno", description: "Marko Babić prvi je prihvatio · 14:41", state: "done" },
      { title: "Izvještaj predan", description: "Rok za izvještaj 30. 11. u 14:41", state: "current" },
      { title: "Isplata", description: "180 mEURC procjenitelju · 20 mEURC naknada", state: "upcoming" },
    ],
    transactions: [
      { method: "postJob", txHash: "0x9f3e2d1c0b9a8f7e6d5c4b3a291807f6e5d4c3b2" },
      { method: "acceptJob", txHash: "0x7b6a5f4e3d2c1b0a9f8e7d6c5b4a39281706f5e4" },
    ],
  },
  {
    id: "1043",
    categoryLabel: "Motocikl",
    icon: "two_wheeler",
    city: "Zagreb",
    status: "Otvoren",
    publicSummary: "Pad pri maloj brzini, bočni poklopac",
    detailedDescription:
      "Motocikl je pao na desni bok pri parkiranju. Oštećen je bočni poklopac i ogrebena ručica kočnice.",
    cardSummary: "Pad pri maloj brzini, oštećen bočni poklopac.",
    cardMeta: "80 mEURC · val 1 · do 20 km",
    cardAction: "Prati posao",
    escrowMeurc: 80,
    postedAt: "28. 11. 2026. u 10:02",
    location: "Zagreb, Savska cesta 41",
    photoCount: 2,
    timeline: [
      { title: "Objavljeno", description: "80 mEURC zaključano u escrowu · 10:02", state: "done" },
      { title: "Val 1 · do 20 km", description: "5 procjenitelja obaviještenih e-mailom", state: "current" },
      { title: "Dodijeljeno", description: "Čeka prvog procjenitelja", state: "upcoming" },
      { title: "Izvještaj predan", description: "Procjenitelj ima 72 h nakon dodjele", state: "upcoming" },
      { title: "Isplata", description: "72 mEURC procjenitelju · 8 mEURC naknada", state: "upcoming" },
    ],
    transactions: [{ method: "postJob", txHash: "0x3c2b1a0f9e8d7c6b5a493827160f5e4d3c2b1a09" }],
  },
  {
    id: "1038",
    categoryLabel: "Osobni automobil",
    icon: "directions_car",
    city: "Zagreb",
    status: "Završen",
    publicSummary: "Ogrebotina na stražnjim vratima",
    detailedDescription:
      "Duboka ogrebotina na lijevim stražnjim vratima nastala na parkiralištu. Lak je oštećen do temeljne boje.",
    cardSummary: "Ogrebotina na stražnjim vratima.",
    cardMeta: "Isplaćeno 90 mEURC",
    cardAction: "Pregledaj izvještaj",
    escrowMeurc: 100,
    postedAt: "14. 11. 2026. u 16:20",
    location: "Zagreb, Vukovarska 58",
    photoCount: 2,
    assessor: IVANA,
    report: {
      fileName: "Izvjestaj_procjene_1038.pdf",
      meta: "1,8 MB · predano 15. 11. u 10:05",
      txHash: "0xe1d2c3b4a5968778695a4b3c2d1e0f9a8b7c6d5e",
    },
    timeline: [
      { title: "Objavljeno", description: "100 mEURC zaključano u escrowu · 16:20", state: "done" },
      { title: "Dodijeljeno", description: "Ivana Horvat prva je prihvatila · 16:31", state: "done" },
      { title: "Izvještaj predan", description: "15. 11. u 10:05", state: "done" },
      { title: "Potvrđeno", description: "Potvrdili ste izvještaj · 15. 11. u 12:40", state: "done" },
      { title: "Isplata", description: "90 mEURC procjenitelju · 10 mEURC naknada", state: "done" },
    ],
    transactions: [
      { method: "postJob", txHash: "0x0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d" },
      { method: "acceptJob", txHash: "0x1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e" },
      { method: "submitReport", txHash: "0xe1d2c3b4a5968778695a4b3c2d1e0f9a8b7c6d5e" },
      { method: "confirmJob", txHash: "0x2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f" },
    ],
  },
  {
    id: "1031",
    categoryLabel: "Osobni automobil",
    icon: "directions_car",
    city: "Velika Gorica",
    status: "Istekao",
    publicSummary: "Tuča, krov i hauba",
    detailedDescription:
      "Nakon tuče na krovu i haubi vidljiva su brojna udubljenja promjera do 2 cm. Stakla nisu oštećena.",
    cardSummary: "Tuča, udubljenja na krovu i haubi.",
    cardMeta: "Vraćeno 100 mEURC",
    cardAction: "Pogledaj detalje",
    escrowMeurc: 100,
    postedAt: "2. 11. 2026. u 7:45",
    location: "Velika Gorica, Zagrebačka 12",
    photoCount: 3,
    timeline: [
      { title: "Objavljeno", description: "100 mEURC zaključano u escrowu · 7:45", state: "done" },
      { title: "Val 1 · do 20 km", description: "Nitko nije prihvatio", state: "done" },
      { title: "Val 2 · do 50 km", description: "Nitko nije prihvatio", state: "done" },
      { title: "Val 3 · cijela HR", description: "Nitko nije prihvatio u 24 h", state: "done" },
      { title: "Povrat", description: "100 mEURC vraćeno na vaš novčanik", state: "done" },
    ],
    transactions: [
      { method: "postJob", txHash: "0x5f60718293a4b5c6d7e8f90a1b2c3d4e5f607182" },
      { method: "expireJob", txHash: "0x60718293a4b5c6d7e8f90a1b2c3d4e5f60718293" },
    ],
  },
];

export function getClientJob(jobId: string): ClientJob | undefined {
  return CLIENT_JOBS.find((job) => job.id === jobId);
}

export function getJobGroup(status: JobStatus): ClientJobGroup {
  switch (status) {
    case "Izvještaj predan":
    case "U sporu":
      return "action";
    case "Otvoren":
    case "Dodijeljen":
      return "active";
    default:
      return "finished";
  }
}

export type JobFilter = "all" | ClientJobGroup;

export const JOB_GROUP_TITLES: Record<ClientJobGroup, string> = {
  action: "Treba vašu akciju",
  active: "Aktivni",
  finished: "Završeni",
};

/** Case- and diacritic-insensitive search over the public Job fields. */
export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

export function filterJobs(jobs: ClientJob[], filter: JobFilter, query = ""): ClientJob[] {
  const q = normalizeSearch(query);
  return jobs.filter((job) => {
    if (filter !== "all" && getJobGroup(job.status) !== filter) return false;
    if (!q) return true;
    const haystack = normalizeSearch(
      [job.categoryLabel, job.city, `#${job.id}`, job.id, job.cardSummary, job.status].join(" ")
    );
    return haystack.includes(q);
  });
}

export function countJobsByGroup(jobs: ClientJob[]): Record<JobFilter, number> {
  const counts: Record<JobFilter, number> = { all: jobs.length, action: 0, active: 0, finished: 0 };
  for (const job of jobs) counts[getJobGroup(job.status)] += 1;
  return counts;
}

export const CLIENT_JOB_STATS = {
  escrowMeurc: 580,
  escrowHint: "3 aktivna posla",
  paidOutMeurc: 90,
  paidOutHint: "1 završen posao",
  avgAssignment: "4 min",
  avgAssignmentHint: "većina u valu 1 (do 20 km)",
} as const;

/* ------------------------------------------------------------------ Escrow split */

/** Platform fee taken from every Job escrow on payout (10 %). */
export const PLATFORM_FEE_BPS = 1_000;

/** Split a Job's escrowed mEURC into the Assessor payout and the platform fee. */
export function splitEscrow(escrowMeurc: number): { assessor: number; fee: number } {
  const fee = Math.round((escrowMeurc * PLATFORM_FEE_BPS) / 10_000 * 1e6) / 1e6;
  return { assessor: Math.round((escrowMeurc - fee) * 1e6) / 1e6, fee };
}

/** Croatian number formatting for mEURC amounts ("1.240 mEURC"). */
export function formatMeurc(amount: number): string {
  return `${new Intl.NumberFormat("hr-HR", { maximumFractionDigits: 2 }).format(amount)} mEURC`;
}

export function shortHash(hash: string): string {
  return hash.length > 12 ? `${hash.slice(0, 6)}…${hash.slice(-4)}` : hash;
}

export function etherscanTxUrl(hash: string): string {
  return `https://sepolia.etherscan.io/tx/${hash}`;
}

/* ------------------------------------------------------------------ Matching, contact, expiry */

const WAVE_NOTES = [
  "Matcher još nije objavio prvi val.",
  "Pozvani su procjenitelji do 20 km. Prvi koji prihvati dobiva posao.",
  "Pozvani su procjenitelji do 50 km. Prvi koji prihvati dobiva posao.",
  "Posao je otvoren svim procjeniteljima s vjerodajnicom za ovu kategoriju.",
] as const;

/** Wave Indicator props for the latest published Matcher wave (0 = none yet). */
export function matchingProgress(wave: number): { current: 1 | 2 | 3; note: string } {
  const w = Math.min(3, Math.max(0, wave));
  return { current: Math.max(1, w) as 1 | 2 | 3, note: WAVE_NOTES[w] };
}

/** `JobMarket.expireJob` reverts with `AcceptWindowOpen` while `now < acceptDeadline` (unix seconds). */
export function acceptWindowState(acceptDeadline: number, nowSeconds: number) {
  return { expirable: nowSeconds >= acceptDeadline, secondsLeft: Math.max(0, acceptDeadline - nowSeconds) };
}

/** `confirmJob`/`openDispute` window: open while `now < reportSubmittedAt + AUTO_RELEASE_WINDOW`, then auto-release. */
export function reportDecisionWindow(reportSubmittedAt: number, nowSeconds: number) {
  const { expirable, secondsLeft } = acceptWindowState(reportSubmittedAt + AUTO_RELEASE_WINDOW_SECONDS, nowSeconds);
  return { open: !expirable, secondsLeft };
}

/** `JobMarket.reclaimMissed` reverts with `ReportWindowOpen` while `now < reportDeadline`. */
export function reclaimMissedState(reportDeadline: number, nowSeconds: number) {
  const { expirable, secondsLeft } = acceptWindowState(reportDeadline, nowSeconds);
  return { reclaimable: expirable, secondsLeft };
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

const TERMINAL: readonly JobStatus[] = ["Završen", "Otkazan", "Istekao"];

/** "Tijek posla" steps, "Transakcije" rows and the final split of a Job, from its `JobMarket` events. */
export function clientJobProgress(
  status: JobStatus,
  escrowMeurc: number,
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

  if (!TERMINAL.includes(status)) {
    if (timeline.length) timeline[timeline.length - 1].state = "current";
    const { assessor, fee } = splitEscrow(escrowMeurc);
    const payout = { title: "Isplata", description: settlementLine({ assessorPayout: assessor, fee, clientRefund: 0 }) };
    const upcoming =
      status === "Otvoren"
        ? [
            { title: "Dodijeljeno", description: "Prvi procjenitelj koji prihvati dobiva posao" },
            { title: "Izvještaj predan", description: "Procjenitelj predaje šifrirani PDF" },
            payout,
          ]
        : status === "Dodijeljen"
          ? [{ title: "Izvještaj predan", description: "Procjenitelj predaje šifrirani PDF" }, payout]
          : status === "Izvještaj predan"
            ? [payout]
            : [{ title: "Odluka super admina", description: "Escrow se dijeli između procjenitelja i vas" }];
    timeline.push(...upcoming.map((s) => ({ ...s, state: "upcoming" as const })));
  }
  return { timeline, transactions, settlement };
}

/** Header line next to the Job status: what happened to the escrow. */
export function escrowNote(job: Pick<ClientJob, "status" | "escrowMeurc" | "settlement">): string {
  if (job.settlement) {
    const { assessorPayout, clientRefund } = job.settlement;
    const paid = `${formatMeurc(assessorPayout)} isplaćeno`;
    return clientRefund > 0 ? `${paid} · ${formatMeurc(clientRefund)} vraćeno vama` : paid;
  }
  if (job.status === "Otkazan" || job.status === "Istekao") return `${formatMeurc(job.escrowMeurc)} vraćeno`;
  return `${formatMeurc(job.escrowMeurc)} u escrowu`;
}

/** Procjenitelj card data from `getAssignedAssessorContactAction`. */
export function toJobAssessor(contact: { walletAddress: string; name: string; email: string; phone: string }): JobAssessor {
  const initials = contact.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
  return {
    name: contact.name,
    initials,
    qualification: `Novčanik ${shortHash(contact.walletAddress)}`,
    email: contact.email,
    phone: contact.phone,
  };
}

/* ------------------------------------------------------------------ Credentials */

export const CLIENT_CREDENTIALS: OwnershipCredential[] = [
  {
    id: "cred-m1",
    categoryLabel: "Osobni automobil",
    categoryCode: "M1",
    icon: "directions_car",
    issuedAt: "12. 11. 2026.",
    validUntil: "12. 11. 2027.",
    commitment: "0x1f9c…a07e",
    usedInJobs: 3,
    status: "Valjan",
    footerNote: "VIN ostaje u pregledniku",
    selectLabel: "Osobni automobil (M1) · 85 kW · vrijedi do 12. 11. 2027.",
    assessmentPriceMeurc: 100,
  },
  {
    id: "cred-boat",
    categoryLabel: "Brodica",
    categoryCode: "B",
    icon: "directions_boat",
    issuedAt: "3. 2. 2026.",
    validUntil: "3. 2. 2027.",
    commitment: "0x8b42…19d3",
    usedInJobs: 1,
    status: "Ističe uskoro",
    footerNote: "Ističe za 67 dana",
    selectLabel: "Brodica · 6,4 m · vrijedi do 3. 2. 2027.",
    assessmentPriceMeurc: 300,
  },
  {
    id: "cred-l",
    categoryLabel: "Motocikl",
    categoryCode: "L",
    icon: "two_wheeler",
    issuedAt: "1. 10. 2025.",
    validUntil: "1. 10. 2026.",
    commitment: "0x5e07…c2b8",
    usedInJobs: 2,
    status: "Istekao",
    footerNote: "Ne vrijedi za nove objave",
    selectLabel: "Motocikl (L) · istekao 1. 10. 2026.",
    assessmentPriceMeurc: 80,
  },
];

export type CredentialFilter = "all" | "valid" | "expired";

export function isCredentialUsable(credential: OwnershipCredential): boolean {
  return credential.status !== "Istekao";
}

export function filterCredentials(
  credentials: OwnershipCredential[],
  filter: CredentialFilter,
  query = ""
): OwnershipCredential[] {
  const q = normalizeSearch(query);
  return credentials.filter((credential) => {
    if (filter === "valid" && !isCredentialUsable(credential)) return false;
    if (filter === "expired" && isCredentialUsable(credential)) return false;
    if (!q) return true;
    return normalizeSearch(
      [credential.categoryLabel, credential.categoryCode, credential.commitment, credential.status].join(" ")
    ).includes(q);
  });
}

/* ------------------------------------------------------------------ Assessment Reports */

export const CLIENT_ASSESSMENT_REPORTS: ClientAssessmentReport[] = [
  {
    id: "report-1042",
    jobId: "1042",
    fileName: "Izvjestaj_procjene_1042.pdf",
    categoryLabel: "Osobni automobil",
    icon: "directions_car",
    assessorName: "Ivana Horvat",
    submittedAt: "28. 11. 2026. u 11:40",
    sizeLabel: "2,4 MB",
    status: "Na čekanju",
    txHash: "0x5c3e7d1a4b2f9e60c8a1d3f5b7e9a0c2d4f6a91b",
  },
  {
    id: "report-1038",
    jobId: "1038",
    fileName: "Izvjestaj_procjene_1038.pdf",
    categoryLabel: "Osobni automobil",
    icon: "directions_car",
    assessorName: "Ivana Horvat",
    submittedAt: "15. 11. 2026. u 10:05",
    sizeLabel: "1,8 MB",
    status: "Završen",
    txHash: "0xe1d2c3b4a5968778695a4b3c2d1e0f9a8b7c6d5e",
  },
];

/* ------------------------------------------------------------------ Notifications */

export const CLIENT_NOTIFICATIONS: ClientNotification[] = [
  {
    id: "n1",
    icon: "description",
    title: "Izvještaj za posao #1042 je predan",
    body: "Ivana Horvat predala je izvještaj. Imate 72 h da ga potvrdite ili otvorite spor.",
    time: "28. 11. u 11:40",
    unread: true,
    href: "/client/jobs/1042",
  },
  {
    id: "n2",
    icon: "person_check",
    title: "Posao #1044 je dodijeljen",
    body: "Marko Babić prihvatio je procjenu teretnog vozila u Rijeci.",
    time: "27. 11. u 14:41",
    unread: true,
    href: "/client/jobs/1044",
  },
  {
    id: "n3",
    icon: "radar",
    title: "Posao #1045 prešao je u val 2",
    body: "Nitko nije prihvatio u valu 1. Sada tražimo procjenitelje do 50 km.",
    time: "28. 11. u 8:15",
    unread: true,
    href: "/client/jobs/1045",
  },
  {
    id: "n4",
    icon: "event_busy",
    title: "Certifikat za brodicu ističe za 67 dana",
    body: "Zatražite obnovu od Registra kako biste mogli objavljivati nove poslove.",
    time: "25. 11. u 9:00",
    unread: false,
    href: "/client/credentials",
  },
  {
    id: "n5",
    icon: "payments",
    title: "Isplata za posao #1038 je izvršena",
    body: "90 mEURC isplaćeno je procjenitelju, 10 mEURC naknade platformi.",
    time: "15. 11. u 12:40",
    unread: false,
    href: "/client/jobs/1038",
  },
];
