/**
 * Pure Assessor-side logic (validation, bitmasks, fee split, payout stats).
 * Kept free of React so it can be unit-tested in Vitest's node environment.
 */
import { formatUnits } from "viem";
import { z } from "zod";
import { ASSET_CATEGORIES } from "@/lib/asset-categories";
import type { AssessorProof, IssuedAssessorCredential } from "@/lib/assessor-credential";
import { AUTO_RELEASE_WINDOW_SECONDS, PLATFORM_FEE_PERCENT, type JobStatus } from "@/lib/job-market";
import { encryptJobPayload, fileToPhoto } from "@/lib/job-encryption";
import { MEURC_DECIMALS } from "@/lib/meurc";
import type { AssessorOffer } from "@/lib/matcher";
import { ASSESSOR_CATEGORIES, type Payout } from "./data";

/* ------------------------------------------------------------------ Fees */

export { PLATFORM_FEE_PERCENT };

export function splitPayout(grossMeurc: number, feeBps: number = PLATFORM_FEE_PERCENT * 100) {
  const fee = Math.round(((grossMeurc * feeBps) / 10_000) * 1e6) / 1e6;
  return { gross: grossMeurc, fee, net: Math.round((grossMeurc - fee) * 1e6) / 1e6 };
}

/** On-chain split of an escrowed price (mEURC base units): fee = price × feeBps / 10 000 floored, as `JobMarket._complete`. */
export function escrowPayout(price: string, feeBps: number) {
  const gross = BigInt(price);
  const fee = (gross * BigInt(feeBps)) / 10_000n;
  const toMeurc = (units: bigint) => Number(formatUnits(units, MEURC_DECIMALS));
  return { gross: toMeurc(gross), fee: toMeurc(fee), net: toMeurc(gross - fee) };
}

/** Croatian display of whole mEURC amounts, e.g. 1200 → "1.200 mEURC". */
export function formatMeurc(amount: number): string {
  return `${amount.toLocaleString("hr-HR")} mEURC`;
}

/* ------------------------------------------------------------------ Category bitmask */

export function categoryBitmask(bits: readonly number[]): number {
  return bits.reduce((mask, bit) => mask | (1 << bit), 0);
}

export function bitsFromMask(mask: number): number[] {
  return ASSESSOR_CATEGORIES.filter((c) => (mask & (1 << c.bit)) !== 0).map((c) => c.bit);
}

/** "Osobni automobili, teretna vozila (bitmaska 3)" — Figma "Što ide na lanac" row. */
export function describeCategories(bits: readonly number[]): string {
  if (bits.length === 0) return "Odabrane kategorije (bitmaska)";
  const labels = ASSESSOR_CATEGORIES.filter((c) => bits.includes(c.bit)).map((c, i) =>
    i === 0 ? c.label : c.label.charAt(0).toLowerCase() + c.label.slice(1)
  );
  return `${labels.join(", ")} (bitmaska ${categoryBitmask(bits)})`;
}

/* ------------------------------------------------------------------ Prijava (application) form */

export const ON_CHAIN_NAME_MAX = 31;
export const LICENCE_MAX_BYTES = 10 * 1024 * 1024;
export const REPORT_MAX_BYTES = 20 * 1024 * 1024;

export interface UploadedFileMeta {
  name: string;
  size: number;
  type: string;
}

function isPdf(file: UploadedFileMeta) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

/** Field keys in on-screen order, used for error counting and the error Callout. */
export const APPLICATION_FIELD_LABELS = {
  onChainName: "ime na lancu",
  email: "e-mail",
  phone: "telefon",
  baseAddress: "baznu adresu",
  categories: "kategorije",
  licenceNumber: "broj licence",
  licence: "licencu",
  consent: "pristanak",
} as const;

export type ApplicationField = keyof typeof APPLICATION_FIELD_LABELS;

export const assessorApplicationSchema = z.object({
  onChainName: z
    .string()
    .trim()
    .min(1, "Upišite ime koje će biti javno na lancu.")
    .superRefine((value, ctx) => {
      if (value.length > ON_CHAIN_NAME_MAX) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Predugo: ${value.length}/${ON_CHAIN_NAME_MAX} znakova. Skratite ime ili koristite inicijale.`,
        });
      }
    }),
  email: z
    .string()
    .trim()
    .email("E-mail nije potpun. Upišite ga u obliku ime@domena.hr."),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\+?[0-9 ()/-]{6,20}$/.test(v), {
      message: "Telefon nije ispravan. Upišite ga u obliku +385 91 555 0142.",
    }),
  baseAddress: z.string().trim().min(3, "Upišite baznu adresu u obliku Ulica i broj, grad."),
  categories: z
    .array(z.number().int().min(0).max(13))
    .min(1, "Odaberite barem jednu kategoriju za koju imate licencu."),
  licenceNumber: z.string().trim().min(3, "Upišite broj licence. Ostaje skriven, na lanac ide samo njegov hash."),
  licence: z
    .custom<UploadedFileMeta | null>()
    .superRefine((file, ctx) => {
      if (!file) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Licenca nije učitana. Povucite PDF licence ili odaberite datoteku.",
        });
        return;
      }
      if (!isPdf(file)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Podržan je samo PDF. Spremite licencu kao PDF i učitajte je ponovno.",
        });
        return;
      }
      if (file.size > LICENCE_MAX_BYTES) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Datoteka je veća od 10 MB. Smanjite sken i učitajte ga ponovno.",
        });
      }
    }),
  consent: z.literal(true, {
    errorMap: () => ({ message: "Potvrdite objavu imena da biste poslali prijavu." }),
  }),
});

export type AssessorApplicationValues = z.input<typeof assessorApplicationSchema>;
export type ApplicationErrors = Partial<Record<ApplicationField, string>>;

export function validateAssessorApplication(values: AssessorApplicationValues): {
  ok: boolean;
  errors: ApplicationErrors;
} {
  const result = assessorApplicationSchema.safeParse(values);
  if (result.success) return { ok: true, errors: {} };
  const errors: ApplicationErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as ApplicationField;
    if (!errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}

/** Server Action input for `submitAssessorApplicationAction`; the licence PDF is already encrypted and pinned. */
export function toApplicationInput(
  values: AssessorApplicationValues,
  upload: { licenceCid: string; licenceKey: string; assessorCommitment: string }
) {
  return {
    name: values.onChainName.trim(),
    email: values.email.trim(),
    phone: values.phone.trim(),
    baseLocation: values.baseAddress.trim(),
    categories: categoryBitmask(values.categories),
    licenceNumber: values.licenceNumber.trim(),
    ...upload,
  };
}

/* ------------------------------------------------------------------ JSON backup of assessorSecret + Credential */

// Typed against `IssuedAssessorCredential` so the hand-written shape cannot drift from it.
const credentialSchema: z.ZodType<IssuedAssessorCredential> = z.object({
  name: z.string(),
  categories: z.number().int(),
  expiry: z.number().int(),
  licenceHash: z.string(),
  assessorCommitment: z.string(),
  issuerKey: z.object({ ax: z.string(), ay: z.string() }),
  signature: z.object({ r8x: z.string(), r8y: z.string(), s: z.string() }),
});

/** localStorage key of the browser-held assessorSecret for a wallet. */
export function assessorSecretStorageKey(address: string): string {
  return `veles:assessorSecret:${address.toLowerCase()}`;
}

/** localStorage key of a sent `register` tx hash not yet recorded by the server (survives reloads). */
export function registerTxStorageKey(address: string): string {
  return `veles:assessorRegisterTx:${address.toLowerCase()}`;
}

export interface AssessorBackup {
  assessorSecret: string;
  credential: IssuedAssessorCredential | null;
}

/** Before approval the file holds only the secret; afterwards it is a full `AssessorCredentialData`. */
export function assessorBackupJson(assessorSecret: string, credential: IssuedAssessorCredential | null): string {
  return JSON.stringify({ ...credential, assessorSecret }, null, 2);
}

export function parseAssessorBackup(text: string): AssessorBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Datoteka nije valjan JSON izvoz tajne procjenitelja.");
  }
  const secret = z.object({ assessorSecret: z.string().regex(/^\d{1,78}$/) }).safeParse(raw);
  if (!secret.success) throw new Error("U datoteci nema valjanog assessorSecret.");
  const credential = credentialSchema.safeParse(raw);
  return { assessorSecret: secret.data.assessorSecret, credential: credential.success ? credential.data : null };
}

/** `AssessorRegistry.register` struct; `name` is public signal 3 (`nameField`). */
export function registerArgs(
  proof: Pick<AssessorProof, "nullifier" | "publicSignals" | "calldata">,
  credential: Pick<IssuedAssessorCredential, "categories" | "expiry">,
  timestamp: bigint
) {
  return {
    nullifier: BigInt(proof.nullifier),
    name: BigInt(proof.publicSignals[3]),
    categories: BigInt(credential.categories),
    expiry: BigInt(credential.expiry),
    timestamp,
    ...proof.calldata,
  };
}

const COUNT_WORDS = ["", "Jedno", "Dva", "Tri", "Četiri", "Pet", "Šest", "Sedam"];

function joinHr(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} i ${items[items.length - 1]}`;
}

/** Figma 55:2816: "Četiri polja treba ispraviti: ime na lancu, e-mail, kategorije i licencu. …" */
export function applicationErrorSummary(errors: ApplicationErrors): string {
  const fields = (Object.keys(APPLICATION_FIELD_LABELS) as ApplicationField[]).filter((f) => errors[f]);
  const n = fields.length;
  const noun = n === 1 ? "polje" : "polja";
  const lead = `${COUNT_WORDS[n] ?? n} ${noun} treba ispraviti`;
  return `${lead}: ${joinHr(fields.map((f) => APPLICATION_FIELD_LABELS[f]))}. Ostali podaci su sačuvani.`;
}

/** Figma 55:2616: "Ispravite 4 označena polja pa pošaljite ponovno." */
export function applicationActionHint(errorCount: number): string {
  const lastTwo = errorCount % 100;
  const last = errorCount % 10;
  const phrase =
    last === 1 && lastTwo !== 11
      ? "označeno polje"
      : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)
        ? "označena polja"
        : "označenih polja";
  return `Ispravite ${errorCount} ${phrase} pa pošaljite ponovno.`;
}

/* ------------------------------------------------------------------ Assessment Report upload */

/** Returns an actionable Croatian error, or null when the PDF can be submitted. */
export function validateReportFile(file: UploadedFileMeta | null): string | null {
  if (!file) return "Učitajte PDF izvještaja prije predaje.";
  if (!isPdf(file)) return "Podržan je samo PDF. Spremite izvještaj kao PDF i učitajte ga ponovno.";
  if (file.size > REPORT_MAX_BYTES) return "Datoteka je veća od 20 MB. Smanjite je i učitajte ponovno.";
  return null;
}

/**
 * Seals the report PDF with the Job description helper (AES-256-GCM); `reportHash` = keccak256 of the
 * ciphertext. Typed application/pdf so `decryptReportPdf` finds it even when the browser gave no MIME type.
 */
export async function encryptReportFile(file: File) {
  const pdf = { ...(await fileToPhoto(file)), type: "application/pdf" };
  const { ciphertext, key, descriptionHash } = await encryptJobPayload({ description: file.name, photos: [pdf] });
  return { ciphertext, key, reportHash: descriptionHash };
}

/** 3.2 MB → "3,2 MB" (Croatian decimal comma). */
export function formatFileSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 0.1) return `${mb.toLocaleString("hr-HR", { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} kB`;
}

export type ReportPhase = "submit" | "missed" | "awaitingClient" | "claimable" | "completed" | "disputed" | "closed";

/**
 * Where the Assessor stands on the report page (unix seconds). Mirrors JobMarket: the
 * `reportDeadline` second is closed for `submitReport`, and `claimAutoRelease` opens at
 * `reportSubmittedAt + autoReleaseWindow`.
 */
export function reportPhase(
  job: { status: JobStatus; reportDeadline: number; reportSubmittedAt: number },
  nowSeconds: number,
  autoReleaseWindowSeconds: number = AUTO_RELEASE_WINDOW_SECONDS
): { phase: ReportPhase; secondsLeft: number } {
  if (job.status === "ASSIGNED") {
    const left = job.reportDeadline - nowSeconds;
    return left > 0 ? { phase: "submit", secondsLeft: left } : { phase: "missed", secondsLeft: 0 };
  }
  if (job.status === "REPORT_SUBMITTED") {
    const left = job.reportSubmittedAt + autoReleaseWindowSeconds - nowSeconds;
    return left > 0 ? { phase: "awaitingClient", secondsLeft: left } : { phase: "claimable", secondsLeft: 0 };
  }
  if (job.status === "COMPLETED") return { phase: "completed", secondsLeft: 0 };
  if (job.status === "DISPUTED") return { phase: "disputed", secondsLeft: 0 };
  return { phase: "closed", secondsLeft: 0 };
}

/* ------------------------------------------------------------------ Earnings */

export function payoutStats(payouts: readonly Payout[]) {
  const paid = payouts.filter((p) => p.status === "paid");
  const pending = payouts.filter((p) => p.status !== "paid");
  const paidNet = paid.reduce((sum, p) => sum + splitPayout(p.grossMeurc).net, 0);
  const paidGross = paid.reduce((sum, p) => sum + p.grossMeurc, 0);
  const paidFee = paid.reduce((sum, p) => sum + splitPayout(p.grossMeurc).fee, 0);
  const pendingNet = pending.reduce((sum, p) => sum + splitPayout(p.grossMeurc).net, 0);
  return {
    paidCount: paid.length,
    paidNet,
    paidGross,
    paidFee,
    pendingCount: pending.length,
    pendingNet,
    averageNet: paid.length ? Math.round(paidNet / paid.length) : 0,
  };
}

export type PayoutFilter = "all" | "pending" | "paid";

export function filterPayouts(payouts: readonly Payout[], filter: PayoutFilter, query: string): Payout[] {
  const q = query.trim().toLowerCase();
  return payouts.filter((p) => {
    if (filter === "pending" && p.status === "paid") return false;
    if (filter === "paid" && p.status !== "paid") return false;
    if (!q) return true;
    return `${p.title} ${p.location} #${p.jobId} posao ${p.jobId}`.toLowerCase().includes(q);
  });
}

export function payoutsToCsv(payouts: readonly Payout[]): string {
  const header = "Posao;Kategorija;Lokacija;Izvještaj predan;Bruto (mEURC);Naknada (mEURC);Neto (mEURC);Status;Transakcija";
  const statusLabel: Record<Payout["status"], string> = {
    ready: "Spremno za isplatu",
    awaiting: "Čeka potvrdu",
    paid: "Isplaćeno",
  };
  const rows = payouts.map((p) => {
    const { gross, fee, net } = splitPayout(p.grossMeurc);
    return [`#${p.jobId}`, p.title, p.location, p.reportSubmittedOn, gross, -fee, net, statusLabel[p.status], p.txHash ?? ""].join(";");
  });
  return [header, ...rows].join("\n");
}

/* ------------------------------------------------------------------ Offers */

/** 42 → "0:42" (Figma "ističe za 0:42"). */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Offer card countdown to `acceptDeadline` (unix seconds). */
export function offerDeadlineLabel(acceptDeadline: number, nowSeconds: number): string {
  const left = acceptDeadline - nowSeconds;
  return left > 0 ? `ističe za ${formatCountdown(left)}` : "rok za prihvaćanje istekao";
}

/** Job Card copy for a Matcher offer (`listAssessorOffersAction`). */
export function toOfferView(offer: AssessorOffer) {
  return {
    id: String(offer.onChainJobId),
    icon: ASSET_CATEGORIES[offer.category]?.icon ?? "help",
    title: offer.categoryLabel,
    summary: offer.publicSummary,
    netMeurc: Number(formatUnits(BigInt(offer.netPayout), MEURC_DECIMALS)),
    distanceLabel: offer.distanceKm === null ? "udaljenost nepoznata" : `~${Math.round(offer.distanceKm)} km`,
    waveLabel: offer.openToAll ? `val ${offer.wave} · otvoreno svima` : `val ${offer.wave}`,
  };
}

const ACCEPT_JOB_REVERTS: Record<string, string> = {
  JobNotOpen: "Drugi procjenitelj potvrdio je transakciju prije vas. Iznos vam nije naplaćen, platili ste samo gas.",
  AcceptWindowClosed: "Rok za prihvaćanje ovog posla je istekao.",
  NotInvited: "Još niste pozvani u trenutnom valu.",
  NotEligibleAssessor: "Vaša vjerodajnica ne pokriva ovu kategoriju ili je opozvana.",
};

/** Maps a decoded `JobMarket.acceptJob` revert (by error name in the viem message) to Croatian copy. */
export function acceptJobErrorMessage(err: unknown): { takenByOther: boolean; message: string } {
  const text = err instanceof Error ? err.message : String(err);
  const name = Object.keys(ACCEPT_JOB_REVERTS).find((n) => text.includes(n));
  return { takenByOther: name === "JobNotOpen", message: name ? ACCEPT_JOB_REVERTS[name] : text };
}

const REPORT_TX_REVERTS: Record<string, string> = {
  ReportWindowClosed: "Rok za predaju izvještaja je istekao.",
  JobNotAssigned: "Posao više nije dodijeljen, izvještaj se ne može predati.",
  NotJobAssessor: "Ovaj posao nije dodijeljen vašem novčaniku.",
  ReportNotSubmitted: "Izvještaj nije predan ili je posao već zatvoren.",
  AutoReleaseWindowOpen: "Klijent još može potvrditi ili otvoriti spor. Pokušajte nakon isteka roka.",
};

/** Maps a decoded `submitReport` / `claimAutoRelease` revert (by error name in the viem message) to Croatian copy. */
export function reportTxErrorMessage(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  const name = Object.keys(REPORT_TX_REVERTS).find((n) => text.includes(n));
  return name ? REPORT_TX_REVERTS[name] : text;
}

/** E-mail link `?job=<id>`: that offer goes first; `missing` names it when it is no longer offered. */
export function focusOffers<T extends { onChainJobId: number }>(offers: T[], jobParam: string | undefined) {
  if (!jobParam) return { offers, missing: null };
  const linked = offers.find((o) => String(o.onChainJobId) === jobParam);
  if (!linked) return { offers, missing: jobParam };
  return { offers: [linked, ...offers.filter((o) => o !== linked)], missing: null };
}
