/**
 * Demo fixtures for the Assessor (Procjenitelj) screens, mirroring the Figma frames
 * (Ponuđeni poslovi 36:1018, Registracija 37:1239, Prijava 55:2263, Predaja izvještaja 38:1405,
 * Zarada 56:2548). No backend exists yet — pages read these typed fixtures directly.
 */
import type { StatusTone } from "@/components/domain";

/* ------------------------------------------------------------------ Credential categories */

export interface AssessorCategory {
  /** Bit index in the Credential category bitmask. */
  bit: number;
  group: "Vozila" | "Plovila";
  /** Plural label used on the Prijava / Registracija forms. */
  label: string;
  /** Classification hint shown under the label. */
  description: string;
  /** Material Symbols ligature for the Category Tile. */
  icon: string;
}

/**
 * Credential category bit order exactly as listed in Figma "Category Tile" (28:285) and the
 * Prijava form: row 1 vozila (M1, N1–N3, L, M2/M3, O, traktori, G), row 2 plovila.
 * "Osobni automobili, teretna vozila" = bits 0 + 1 = bitmaska 3 (Registracija frame).
 */
export const ASSESSOR_CATEGORIES: readonly AssessorCategory[] = [
  { bit: 0, group: "Vozila", label: "Osobni automobili", description: "M1 · snaga motora (kW)", icon: "directions_car" },
  { bit: 1, group: "Vozila", label: "Teretna vozila", description: "N1–N3 · nosivost (t)", icon: "local_shipping" },
  { bit: 2, group: "Vozila", label: "Motocikli, mopedi i četverocikli", description: "L · obujam (cm³), električni u kW", icon: "two_wheeler" },
  { bit: 3, group: "Vozila", label: "Autobusi", description: "M2, M3 · broj sjedala i namjena", icon: "directions_bus" },
  { bit: 4, group: "Vozila", label: "Priključna vozila", description: "O · nosivost (t)", icon: "rv_hookup" },
  { bit: 5, group: "Vozila", label: "Traktori i radni strojevi", description: "Snaga (kW) ili vrsta stroja", icon: "agriculture" },
  { bit: 6, group: "Vozila", label: "Specijalna vozila", description: "G · namjena uz nosivost ili snagu", icon: "fire_truck" },
  { bit: 7, group: "Plovila", label: "Brodice", description: "Do 15 m · motor iznad 15 kW", icon: "directions_boat" },
  { bit: 8, group: "Plovila", label: "Jahte", description: "Iznad 15 m · obvezno i kasko", icon: "sailing" },
  { bit: 9, group: "Plovila", label: "Jedrilice", description: "Jarbol, jedra, pomoćni motor", icon: "sailing" },
  { bit: 10, group: "Plovila", label: "Brza plovila", description: "Gliseri i jet-ski", icon: "speed" },
  { bit: 11, group: "Plovila", label: "Gospodarska plovila", description: "Charter i prijevoz putnika", icon: "directions_boat_filled" },
  { bit: 12, group: "Plovila", label: "Ribarski i radni brodovi", description: "Iznad 15 m ili 15 GT", icon: "anchor" },
  { bit: 13, group: "Plovila", label: "Plovila u gradnji ili na suhom vezu", description: "Požar, krađa, nepogode", icon: "construction" },
] as const;

/* ------------------------------------------------------------------ Assessor profile & Credential */

export const ASSESSOR_PROFILE = {
  onChainName: "Ivana Horvat",
  email: "ivana.horvat@primjer.hr",
  phone: "+385 91 555 0142",
  baseAddress: "Ozaljska 93, Zagreb",
  baseCity: "Zagreb",
  baseArea: "Trešnjevka · val 1 do 20 km",
  /** Bits 0 + 1 → bitmaska 3. */
  categoryBits: [0, 1],
  applicationSentOn: "26. 11. 2026.",
  licence: {
    fileName: "Licenca_HKPS_2024.pdf",
    meta: "1,1 MB · pregledao super admin 27. 11. 2026.",
  },
  credentialValidUntil: "30. 6. 2027.",
  credentialShortCategories: "Osobno, teretno",
  /** Masked assessorSecret preview; the real secret lives only in the browser. */
  secretPreview: "assessorSecret · 0x1b9e…••••",
  reputation: { completed: 24, disputes: 0, missed: 1 },
} as const;

/* ------------------------------------------------------------------ Jobs */

export type AssessorJobStatus =
  | "Otvoren"
  | "Već dodijeljen"
  | "Dodijeljen"
  | "Izvještaj predan"
  | "Završen";

export interface AssessorJob {
  id: string;
  /** Category Tile icon. */
  icon: string;
  title: string;
  location: string;
  status: AssessorJobStatus;
  statusTone?: StatusTone;
  /** Public damage summary shown on the Job Card. */
  summary: string;
  /** Gross escrow in whole mEURC. */
  grossMeurc: number;
  /** Matcher wave (1 = 20 km, 2 = 50 km). */
  wave?: 1 | 2;
  distanceKm?: number;
  /** Seconds left to accept an invite (Ponuđeni only). */
  expiresInSeconds?: number;
  /** Detail-page copy for assigned Jobs. */
  assignedOn?: string;
  reportDeadline?: string;
  reportDeadlineLeft?: string;
  payoutWithin?: string;
  description?: string;
  vehicleLocation?: string;
  clientAddress?: string;
  photoCount?: number;
  submittedReport?: { fileName: string; meta: string; cid: string; submittedOn: string };
}

/** Invites currently offered to this Assessor (Figma "Novi pozivi"). */
export const OFFERED_JOBS: AssessorJob[] = [
  {
    id: "1047",
    icon: "directions_car",
    title: "Osobno vozilo",
    location: "Zagreb",
    status: "Otvoren",
    summary: "Sudar na raskrižju, prednji dio.",
    grossMeurc: 100,
    wave: 1,
    distanceKm: 6,
    expiresInSeconds: 42,
  },
  {
    id: "1048",
    icon: "local_shipping",
    title: "Teretno vozilo",
    location: "Sesvete",
    status: "Otvoren",
    summary: "Ogreben bok prikolice pri parkiranju.",
    grossMeurc: 200,
    wave: 2,
    distanceKm: 14,
    expiresInSeconds: 58,
  },
  {
    id: "1046",
    icon: "directions_car",
    title: "Osobno vozilo",
    location: "Zagreb",
    status: "Već dodijeljen",
    statusTone: "neutral",
    summary: "Udubljenje na stražnjim vratima.",
    grossMeurc: 100,
    wave: 1,
  },
];

/** Jobs assigned to this Assessor on-chain (Figma "Moji aktivni poslovi"). */
export const ASSIGNED_JOBS: AssessorJob[] = [
  {
    id: "1044",
    icon: "local_shipping",
    title: "Teretno vozilo",
    location: "Rijeka",
    status: "Dodijeljen",
    summary: "Oštećena stranica sanduka nakon utovara.",
    grossMeurc: 200,
    wave: 1,
    distanceKm: 3,
    assignedOn: "28. 11. 2026. u 10:05",
    reportDeadline: "30. 11. u 14:00",
    reportDeadlineLeft: "2 d 4 h",
    description:
      "Pri utovaru u luci viličar je udario u desnu stranicu sanduka. Stranica je udubljena oko 40 cm, a zaštitna letvica je otpala. Vozilo je parkirano na terminalu.",
    vehicleLocation: "Riječka luka, Rijeka · ~3 km od vas",
    clientAddress: "0x9c11…7b20 · 4 objavljena posla",
    photoCount: 4,
  },
  {
    id: "1042",
    icon: "directions_car",
    title: "Osobno vozilo",
    location: "Zagreb",
    status: "Izvještaj predan",
    summary: "Sudar na raskrižju, prednji dio.",
    grossMeurc: 100,
    wave: 1,
    distanceKm: 5,
    assignedOn: "24. 11. 2026. u 09:12",
    reportDeadline: "26. 11. u 13:00",
    payoutWithin: "47 h",
    description:
      "Na raskrižju Savske i Vukovarske drugo vozilo udarilo je u prednji dio. Oštećeni su branik, desno svjetlo i hauba. Vozilo je u voznom stanju.",
    vehicleLocation: "Savska cesta, Zagreb · ~5 km od vas",
    clientAddress: "0x4f2a…19c8 · 2 objavljena posla",
    photoCount: 3,
    submittedReport: {
      fileName: "Izvjestaj_procjene_1042.pdf",
      meta: "2,4 MB · predano 26. 11. 2026. u 11:40",
      cid: "bafy…k3q7",
      submittedOn: "26. 11. 2026.",
    },
  },
];

/** Completed Jobs (Figma "Završeni" tab count is 24; demo lists the four paid-out ones). */
export const COMPLETED_JOBS: AssessorJob[] = [
  { id: "1038", icon: "directions_car", title: "Osobni automobil", location: "Zagreb", status: "Završen", summary: "Ogrebotine na lijevom boku nakon parkiranja.", grossMeurc: 100 },
  { id: "1029", icon: "directions_boat", title: "Brodica", location: "Split", status: "Završen", summary: "Oštećen trup pri pristajanju u marini.", grossMeurc: 200 },
  { id: "1021", icon: "directions_car", title: "Osobni automobil", location: "Velika Gorica", status: "Završen", summary: "Tuča, udubljenja na krovu i haubi.", grossMeurc: 140 },
  { id: "1012", icon: "local_shipping", title: "Teretno vozilo", location: "Zagreb", status: "Završen", summary: "Razbijeno stražnje svjetlo i branik.", grossMeurc: 80 },
];

export const COMPLETED_JOBS_TOTAL = 24;

export function findAssignedJob(jobId: string): AssessorJob | undefined {
  return ASSIGNED_JOBS.find((job) => job.id === jobId);
}

/* ------------------------------------------------------------------ Payouts (Zarada) */

export type PayoutStatus = "ready" | "awaiting" | "paid";

export interface Payout {
  jobId: string;
  icon: string;
  title: string;
  location: string;
  reportSubmittedOn: string;
  grossMeurc: number;
  status: PayoutStatus;
  /** Hours left before the 72 h auto-payout window closes (awaiting only). */
  awaitingHours?: number;
  txHash?: string;
}

export const PAYOUTS: Payout[] = [
  { jobId: "1044", icon: "local_shipping", title: "Teretno vozilo", location: "Rijeka", reportSubmittedOn: "25. 11. 2026.", grossMeurc: 200, status: "ready" },
  { jobId: "1043", icon: "two_wheeler", title: "Motocikl", location: "Zagreb", reportSubmittedOn: "27. 11. 2026.", grossMeurc: 80, status: "awaiting", awaitingHours: 46 },
  { jobId: "1038", icon: "directions_car", title: "Osobni automobil", location: "Zagreb", reportSubmittedOn: "18. 11. 2026.", grossMeurc: 100, status: "paid", txHash: "0x7a2c…913f" },
  { jobId: "1029", icon: "directions_boat", title: "Brodica", location: "Split", reportSubmittedOn: "9. 11. 2026.", grossMeurc: 200, status: "paid", txHash: "0x3e81…a0c4" },
  { jobId: "1021", icon: "directions_car", title: "Osobni automobil", location: "Velika Gorica", reportSubmittedOn: "2. 11. 2026.", grossMeurc: 140, status: "paid", txHash: "0xb914…27de" },
  { jobId: "1012", icon: "local_shipping", title: "Teretno vozilo", location: "Zagreb", reportSubmittedOn: "28. 10. 2026.", grossMeurc: 80, status: "paid", txHash: "0x51f0…6b3a" },
];

export const EARNINGS_REPUTATION = [
  { label: "Završeni poslovi", value: "12", hint: "Brojač completedJobs na lancu" },
  { label: "Propušteni rokovi", value: "0", hint: "Brojač missedJobs na lancu" },
  { label: "Sporovi", value: "1", hint: "Riješen u vašu korist, 21. 10. 2026." },
  { label: "Certifikat vrijedi do", value: "30. 6. 2027.", hint: "Obnova preko nove prijave" },
] as const;

/** Sepolia explorer base for Tx Link (Figma 29:362). */
export const SEPOLIA_TX_URL = "https://sepolia.etherscan.io/tx/";
