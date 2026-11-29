/**
 * Pure Super Admin logic (no React): platform setting parsing/validation, dispute split maths,
 * Credential expiry dates and simulated Registry form validation. Covered by `test/admin-logic.test.ts`.
 */
import { isAddress } from "viem";
import { normalizeWalletAddress } from "@/lib/web3-config";

/* ------------------------------------------------------------------ Numbers & formatting */

const HR_NUMBER = new Intl.NumberFormat("hr-HR", { maximumFractionDigits: 2 });

/** "1.240" / "7,5" — Croatian grouping and decimal comma. */
export function formatNumberHr(value: number): string {
  return HR_NUMBER.format(value);
}

/** mEURC has 6 decimals; amounts are kept as bigint micro-units to avoid float drift. */
export const MEURC_DECIMALS = 6;
export const MEURC_UNIT = 10n ** BigInt(MEURC_DECIMALS);

export function meurc(whole: number): bigint {
  return BigInt(Math.round(whole * 1_000_000));
}

/** Formats micro-units as "162 mEURC" (up to 2 decimals, Croatian locale). */
export function formatMeurc(micro: bigint, { sign }: { sign?: "minus" } = {}): string {
  const whole = Number(micro) / Number(MEURC_UNIT);
  const prefix = sign === "minus" ? "−" : "";
  return `${prefix}${formatNumberHr(whole)} mEURC`;
}

/** "0x71b4…e03d" */
export function shortAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/* ------------------------------------------------------------------ Platform fee */

/** Upper bound for the platform fee accepted by the UI (JobMarket `setFee` takes basis points). */
export const MAX_FEE_PERCENT = 20;

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Parses a fee typed as "10 %", "10%", "7,5" or "7.5" into basis points (10 % → 1000 bps).
 * Allows at most two decimals (1 bps resolution).
 */
export function parseFeePercent(input: string): ParseResult<number> {
  const cleaned = input.replace(/\s+/g, "").replace(/%$/, "").replace(",", ".");
  if (cleaned === "") return { ok: false, error: "Unesite naknadu u postocima." };
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { ok: false, error: "Naknada mora biti broj s najviše dvije decimale, npr. 10 %." };
  }
  const percent = Number(cleaned);
  if (percent < 0 || percent > MAX_FEE_PERCENT) {
    return { ok: false, error: `Naknada mora biti između 0 i ${MAX_FEE_PERCENT} %.` };
  }
  return { ok: true, value: Math.round(percent * 100) };
}

export function formatFeeBps(bps: number): string {
  return `${formatNumberHr(bps / 100)} %`;
}

/* ------------------------------------------------------------------ Treasury address */

export const TREASURY_ADDRESS_ERROR = "Adresa nije valjana. Provjerite da ima 42 znaka i počinje s 0x.";

/** Validates and checksums an EVM address (viem `getAddress` via `normalizeWalletAddress`). */
export function validateTreasuryAddress(input: string): ParseResult<`0x${string}`> {
  const trimmed = input.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(trimmed) || !isAddress(trimmed, { strict: false })) {
    return { ok: false, error: TREASURY_ADDRESS_ERROR };
  }
  try {
    return { ok: true, value: normalizeWalletAddress(trimmed) };
  } catch {
    return { ok: false, error: TREASURY_ADDRESS_ERROR };
  }
}

/* ------------------------------------------------------------------ Time windows */

export type WindowKey = "wave" | "accept" | "report" | "autoRelease";
export const WINDOW_KEYS: WindowKey[] = ["wave", "accept", "report", "autoRelease"];
export type WindowValues = Record<WindowKey, string>;
export type WindowMode = "production" | "demo";

export const WINDOW_PRESETS: Record<WindowMode, WindowValues> = {
  production: { wave: "15 min", accept: "24 h", report: "5 dana", autoRelease: "72 h" },
  demo: { wave: "1 min", accept: "5 min", report: "3 min", autoRelease: "2 min" },
};

const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  sek: 1,
  min: 60,
  h: 3600,
  sat: 3600,
  sata: 3600,
  sati: 3600,
  d: 86400,
  dan: 86400,
  dana: 86400,
};

const MAX_WINDOW_SECONDS = 30 * 86400;

/** Parses "15 min", "24 h", "5 dana" into seconds (minimum 1 min, maximum 30 dana). */
export function parseDuration(input: string): ParseResult<number> {
  const match = input.trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?)\s*([a-zčćšđž]+)$/);
  if (!match) return { ok: false, error: "Unesite trajanje, npr. 15 min, 24 h ili 5 dana." };
  const unit = UNIT_SECONDS[match[2]];
  if (!unit) return { ok: false, error: "Jedinica mora biti s, min, h ili dana." };
  const seconds = Math.round(Number(match[1].replace(",", ".")) * unit);
  if (seconds < 60) return { ok: false, error: "Najkraći prozor je 1 min." };
  if (seconds > MAX_WINDOW_SECONDS) return { ok: false, error: "Najdulji prozor je 30 dana." };
  return { ok: true, value: seconds };
}

/** Returns the preset whose values parse to the same durations, or null for custom values. */
export function matchWindowPreset(values: WindowValues): WindowMode | null {
  for (const mode of Object.keys(WINDOW_PRESETS) as WindowMode[]) {
    const preset = WINDOW_PRESETS[mode];
    const same = WINDOW_KEYS.every((key) => {
      const a = parseDuration(values[key]);
      const b = parseDuration(preset[key]);
      return a.ok && b.ok && a.value === b.value;
    });
    if (same) return mode;
  }
  return null;
}

/* ------------------------------------------------------------------ Settings form */

export interface PlatformSettingsValues {
  fee: string;
  treasury: string;
  windows: WindowValues;
}

export interface PlatformSettingsErrors {
  fee?: string;
  treasury?: string;
  windows: Partial<Record<WindowKey, string>>;
}

export interface PlatformSettingsAnalysis {
  errors: PlatformSettingsErrors;
  valid: boolean;
  /** Section `setFee(feeBps, treasury)` changed. */
  feeDirty: boolean;
  /** Section `setWindows(...)` changed. */
  windowsDirty: boolean;
  dirty: boolean;
  canSave: boolean;
  /** Human reason why saving is unavailable (for aria-disabled helper text). */
  disabledReason: string | null;
}

function sameParsed<T>(a: ParseResult<T>, b: ParseResult<T>, rawA: string, rawB: string): boolean {
  if (a.ok && b.ok) return a.value === b.value;
  return rawA.trim() === rawB.trim();
}

/** Validates the whole settings form and compares it against the last saved values. */
export function analyzePlatformSettings(
  values: PlatformSettingsValues,
  saved: PlatformSettingsValues
): PlatformSettingsAnalysis {
  const fee = parseFeePercent(values.fee);
  const treasury = validateTreasuryAddress(values.treasury);
  const errors: PlatformSettingsErrors = { windows: {} };
  if (!fee.ok) errors.fee = fee.error;
  if (!treasury.ok) errors.treasury = treasury.error;

  let windowsDirty = false;
  for (const key of WINDOW_KEYS) {
    const parsed = parseDuration(values.windows[key]);
    if (!parsed.ok) errors.windows[key] = parsed.error;
    if (!sameParsed(parsed, parseDuration(saved.windows[key]), values.windows[key], saved.windows[key])) {
      windowsDirty = true;
    }
  }

  const savedTreasury = validateTreasuryAddress(saved.treasury);
  const feeDirty =
    !sameParsed(fee, parseFeePercent(saved.fee), values.fee, saved.fee) ||
    !(treasury.ok && savedTreasury.ok
      ? treasury.value === savedTreasury.value
      : values.treasury.trim() === saved.treasury.trim());

  const valid = !errors.fee && !errors.treasury && Object.keys(errors.windows).length === 0;
  const dirty = feeDirty || windowsDirty;
  const canSave = valid && dirty;
  const disabledReason = !dirty
    ? "Nema promjena za spremanje."
    : !valid
      ? "Ispravite označena polja prije spremanja."
      : null;

  return { errors, valid, feeDirty, windowsDirty, dirty, canSave, disabledReason };
}

/* ------------------------------------------------------------------ Dispute split */

export const SPLIT_STEP_PERCENT = 5;

export interface DisputeSplit {
  clientRefund: bigint;
  assessorGross: bigint;
  platformFee: bigint;
  assessorNet: bigint;
  /** Basis points sent to `resolveDispute(jobId, assessorBps)`. */
  assessorBps: number;
}

/** Clamps and snaps a percentage to the 5 % slider step. */
export function snapSplitPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  const clamped = Math.min(100, Math.max(0, percent));
  return Math.round(clamped / SPLIT_STEP_PERCENT) * SPLIT_STEP_PERCENT;
}

/** Splits an escrow between Client and Assessor; the platform fee applies to the Assessor part only. */
export function computeDisputeSplit(escrow: bigint, assessorPercent: number, feeBps: number): DisputeSplit {
  const assessorBps = snapSplitPercent(assessorPercent) * 100;
  const assessorGross = (escrow * BigInt(assessorBps)) / 10_000n;
  const platformFee = (assessorGross * BigInt(feeBps)) / 10_000n;
  return {
    clientRefund: escrow - assessorGross,
    assessorGross,
    platformFee,
    assessorNet: assessorGross - platformFee,
    assessorBps,
  };
}

/* ------------------------------------------------------------------ Dates */

/** Parses a Croatian date "30. 6. 2027." (trailing dot and spaces optional). */
export function parseHrDate(input: string): Date | null {
  const match = input.trim().match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\.?$/);
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

export function formatHrDate(date: Date): string {
  return `${date.getUTCDate()}. ${date.getUTCMonth() + 1}. ${date.getUTCFullYear()}.`;
}

/** Validates a Credential expiry: a real date strictly after `today`. */
export function validateExpiryDate(input: string, today: Date = new Date()): ParseResult<Date> {
  const date = parseHrDate(input);
  if (!date) return { ok: false, error: "Unesite datum u obliku 30. 6. 2027." };
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (date.getTime() <= todayUtc) return { ok: false, error: "Rok valjanosti mora biti u budućnosti." };
  return { ok: true, value: date };
}

/* ------------------------------------------------------------------ Revoke Credential */

export const MIN_REVOKE_REASON_LENGTH = 10;

export function validateRevokeReason(reason: string): ParseResult<string> {
  const trimmed = reason.trim();
  if (trimmed.length < MIN_REVOKE_REASON_LENGTH) {
    return { ok: false, error: `Upišite razlog opoziva (najmanje ${MIN_REVOKE_REASON_LENGTH} znakova).` };
  }
  return { ok: true, value: trimmed };
}

/* ------------------------------------------------------------------ Assessor status */

export type AssessorStatus = "unregistered" | "active" | "expiring" | "expired" | "revoked";

export const ASSESSOR_STATUS_LABEL: Record<AssessorStatus, string> = {
  unregistered: "Čeka registraciju",
  active: "Aktivan",
  expiring: "Istječe uskoro",
  expired: "Istekao",
  revoked: "Opozvan",
};

const EXPIRING_SECONDS = 30 * 86_400;

/** Status from the recorded registration/revocation and the on-chain Credential expiry (Unix seconds). */
export function assessorStatus(
  a: { active: boolean; revokedAt: string | null; expiry: number },
  nowSeconds: number
): AssessorStatus {
  if (a.revokedAt) return "revoked";
  if (!a.active) return "unregistered";
  if (a.expiry <= nowSeconds) return "expired";
  return a.expiry - nowSeconds < EXPIRING_SECONDS ? "expiring" : "active";
}

/* ------------------------------------------------------------------ Registry (simulated) */

export type CriterionKind = "powerKw" | "payloadT" | "displacementCm3" | "seats" | "lengthM";

export interface RegistryCategory {
  bit: number;
  label: string;
  icon: string;
  /** Homologation class shown next to the label, e.g. "M1". */
  code?: string;
  criteria: CriterionKind[];
}

export const CRITERION_META: Record<CriterionKind, { label: string; unit: string; integer: boolean }> = {
  powerKw: { label: "Snaga motora (kW)", unit: "kW", integer: true },
  payloadT: { label: "Nosivost (t)", unit: "t", integer: false },
  displacementCm3: { label: "Obujam motora (cm³)", unit: "cm³", integer: true },
  seats: { label: "Broj sjedala", unit: "sjedala", integer: true },
  lengthM: { label: "Duljina (m)", unit: "m", integer: false },
};

export function parseCriterion(kind: CriterionKind, input: string): ParseResult<number> {
  const meta = CRITERION_META[kind];
  const cleaned = input.trim().replace(",", ".");
  const pattern = meta.integer ? /^\d+$/ : /^\d+(\.\d{1,2})?$/;
  if (!pattern.test(cleaned) || Number(cleaned) <= 0) {
    return {
      ok: false,
      error: meta.integer ? "Unesite pozitivan cijeli broj." : "Unesite pozitivan broj, npr. 7,5.",
    };
  }
  return { ok: true, value: Number(cleaned) };
}

/** "M1 · 85 kW", "7,5 m · 40 kW", "N2 · nosivost 8 t", "L · 650 cm³" */
export function describeCriteria(
  category: Pick<RegistryCategory, "code">,
  criteria: Partial<Record<CriterionKind, number>>
): string {
  const parts: string[] = [];
  if (category.code) parts.push(category.code);
  for (const [kind, value] of Object.entries(criteria) as [CriterionKind, number][]) {
    const text = `${formatNumberHr(value)} ${CRITERION_META[kind].unit}`;
    parts.push(kind === "payloadT" ? `nosivost ${text}` : text);
  }
  return parts.join(" · ");
}

export function validateAssetIdentifier(input: string): ParseResult<string> {
  const normalized = input.trim().toUpperCase().replace(/\s+/g, " ");
  if (normalized.length < 4 || normalized.length > 32 || !/^[A-Z0-9ČĆŠĐŽ -]+$/.test(normalized)) {
    return { ok: false, error: "Unesite VIN, registracijsku oznaku ili broj plovila (4–32 znaka)." };
  }
  return { ok: true, value: normalized };
}
