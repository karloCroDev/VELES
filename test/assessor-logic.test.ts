import { describe, expect, it } from "vitest";
import { ASSESSOR_CATEGORIES, ASSIGNED_JOBS, PAYOUTS, findAssignedJob } from "@/components/assessor/data";
import {
  applicationActionHint,
  applicationErrorSummary,
  bitsFromMask,
  categoryBitmask,
  describeCategories,
  filterPayouts,
  formatCountdown,
  formatMeurc,
  payoutStats,
  payoutsToCsv,
  splitPayout,
  validateAssessorApplication,
  validateReportFile,
  assessorBackupJson,
  parseAssessorBackup,
  registerArgs,
  toApplicationInput,
  type AssessorApplicationValues,
} from "@/components/assessor/logic";
import type { IssuedAssessorCredential } from "@/lib/assessor-credential";
import { ROLE_NAV, getActiveNavHref } from "@/components/shell/nav-config";

const pdf = { name: "Licenca.pdf", size: 1_100_000, type: "application/pdf" };

const valid: AssessorApplicationValues = {
  onChainName: "Ivana Horvat",
  email: "ivana.horvat@primjer.hr",
  phone: "+385 91 555 0142",
  baseAddress: "Ozaljska 93, Zagreb",
  categories: [0, 1],
  licenceNumber: "HKPS-2024-0815",
  licence: pdf,
  consent: true,
};

const credential: IssuedAssessorCredential = {
  name: "Ivana Horvat",
  categories: 3,
  expiry: 1_814_400_000,
  licenceHash: "123",
  assessorCommitment: "456",
  issuerKey: { ax: "1", ay: "2" },
  signature: { r8x: "3", r8y: "4", s: "5" },
};

describe("Assessor Credential categories", () => {
  it("has 14 categories in Figma bit order", () => {
    expect(ASSESSOR_CATEGORIES.map((c) => c.bit)).toEqual([...Array(14).keys()]);
    expect(ASSESSOR_CATEGORIES.filter((c) => c.group === "Vozila")).toHaveLength(7);
  });

  it("encodes Osobni automobili + Teretna vozila as bitmaska 3", () => {
    expect(categoryBitmask([0, 1])).toBe(3);
    expect(bitsFromMask(3)).toEqual([0, 1]);
    expect(describeCategories([0, 1])).toBe("Osobni automobili, teretna vozila (bitmaska 3)");
    expect(describeCategories([])).toBe("Odabrane kategorije (bitmaska)");
  });
});

describe("Assessor application (Prijava) validation", () => {
  it("accepts a complete application", () => {
    expect(validateAssessorApplication(valid)).toEqual({ ok: true, errors: {} });
  });

  it("reproduces the Figma error state (55:2566)", () => {
    const { ok, errors } = validateAssessorApplication({
      ...valid,
      onChainName: "Ivana Horvat-Kovačević, ovl. procjeniteljica",
      email: "ivana.horvat@",
      categories: [],
      licence: { name: "Licenca_sken.jpg", size: 800_000, type: "image/jpeg" },
    });
    expect(ok).toBe(false);
    expect(errors.onChainName).toBe("Predugo: 44/31 znakova. Skratite ime ili koristite inicijale.");
    expect(errors.email).toBe("E-mail nije potpun. Upišite ga u obliku ime@domena.hr.");
    expect(errors.categories).toBe("Odaberite barem jednu kategoriju za koju imate licencu.");
    expect(errors.licence).toBe("Podržan je samo PDF. Spremite licencu kao PDF i učitajte je ponovno.");
    expect(Object.keys(errors)).toHaveLength(4);
    expect(applicationErrorSummary(errors)).toBe(
      "Četiri polja treba ispraviti: ime na lancu, e-mail, kategorije i licencu. Ostali podaci su sačuvani."
    );
    expect(applicationActionHint(4)).toBe("Ispravite 4 označena polja pa pošaljite ponovno.");
  });

  it("requires a licence and consent", () => {
    const { errors } = validateAssessorApplication({ ...valid, licence: null, consent: false as unknown as true });
    expect(errors.licence).toMatch(/Licenca nije učitana/);
    expect(errors.consent).toMatch(/Potvrdite objavu imena/);
  });

  it("uses Croatian plural forms in the action hint", () => {
    expect(applicationActionHint(1)).toBe("Ispravite 1 označeno polje pa pošaljite ponovno.");
    expect(applicationActionHint(5)).toBe("Ispravite 5 označenih polja pa pošaljite ponovno.");
  });
});

describe("Assessment Report upload", () => {
  it("only accepts PDFs up to 20 MB", () => {
    expect(validateReportFile(null)).toMatch(/Učitajte PDF/);
    expect(validateReportFile({ name: "a.png", size: 10, type: "image/png" })).toMatch(/samo PDF/);
    expect(validateReportFile({ name: "a.pdf", size: 21 * 1024 * 1024, type: "application/pdf" })).toMatch(/20 MB/);
    expect(validateReportFile({ name: "Izvjestaj.pdf", size: 3_300_000, type: "application/pdf" })).toBeNull();
  });
});

describe("Assessor earnings", () => {
  it("splits payouts with the 10% platform fee", () => {
    expect(splitPayout(200)).toEqual({ gross: 200, fee: 20, net: 180 });
    expect(formatMeurc(180)).toBe("180 mEURC");
  });

  it("matches the Figma Zarada stat tiles", () => {
    const s = payoutStats(PAYOUTS);
    expect(s.paidNet).toBe(468);
    expect(s.pendingNet).toBe(252);
    expect(s.paidFee).toBe(52);
    expect(s.paidGross).toBe(520);
    expect(s.averageNet).toBe(117);
  });

  it("filters payouts by tab and search", () => {
    expect(filterPayouts(PAYOUTS, "all", "")).toHaveLength(6);
    expect(filterPayouts(PAYOUTS, "pending", "")).toHaveLength(2);
    expect(filterPayouts(PAYOUTS, "paid", "")).toHaveLength(4);
    expect(filterPayouts(PAYOUTS, "all", "split").map((p) => p.jobId)).toEqual(["1029"]);
    expect(filterPayouts(PAYOUTS, "all", "#1044").map((p) => p.jobId)).toEqual(["1044"]);
  });

  it("exports a CSV statement", () => {
    const csv = payoutsToCsv(PAYOUTS).split("\n");
    expect(csv).toHaveLength(7);
    expect(csv[1]).toContain("#1044;Teretno vozilo;Rijeka;25. 11. 2026.;200;-20;180;Spremno za isplatu");
  });
});

describe("Assessor offers & routing", () => {
  it("formats the invite countdown", () => {
    expect(formatCountdown(42)).toBe("0:42");
    expect(formatCountdown(125)).toBe("2:05");
    expect(formatCountdown(-3)).toBe("0:00");
  });

  it("resolves assigned Jobs for the report route", () => {
    expect(findAssignedJob("1044")?.status).toBe("Dodijeljen");
    expect(findAssignedJob("9999")).toBeUndefined();
    expect(ASSIGNED_JOBS.every((j) => j.assignedOn && j.description)).toBe(true);
  });

  it("highlights Moj certifikat for the Prijava and Registracija routes", () => {
    const items = ROLE_NAV.assessor.items;
    expect(getActiveNavHref(items, "/assessor/register")).toBe("/assessor/credential");
    expect(getActiveNavHref(items, "/assessor/jobs/1044/report")).toBe("/assessor/jobs");
  });
});

describe("Assessor application submission", () => {
  it("maps the form to the Server Action input with a category bitmask", () => {
    expect(
      toApplicationInput(valid, { licenceCid: "bafylicence", licenceKey: "k", assessorCommitment: "456" })
    ).toEqual({
      name: "Ivana Horvat",
      email: "ivana.horvat@primjer.hr",
      phone: "+385 91 555 0142",
      baseLocation: "Ozaljska 93, Zagreb",
      categories: 3,
      licenceNumber: "HKPS-2024-0815",
      licenceCid: "bafylicence",
      licenceKey: "k",
      assessorCommitment: "456",
    });
  });

  it("requires the licence number", () => {
    expect(validateAssessorApplication({ ...valid, licenceNumber: " " }).errors.licenceNumber).toMatch(/broj licence/);
  });
});

describe("Assessor JSON backup", () => {
  it("round-trips the secret alone before approval", () => {
    expect(parseAssessorBackup(assessorBackupJson("789", null))).toEqual({ assessorSecret: "789", credential: null });
  });

  it("round-trips the secret and the Credential after approval", () => {
    expect(parseAssessorBackup(assessorBackupJson("789", credential))).toEqual({ assessorSecret: "789", credential });
  });

  it("rejects files that are not a VELES backup", () => {
    expect(() => parseAssessorBackup("not json")).toThrow(/JSON/);
    expect(() => parseAssessorBackup(JSON.stringify({ assessorSecret: "0x1b" }))).toThrow(/assessorSecret/);
  });
});

describe("Assessor register calldata", () => {
  it("builds the AssessorRegistry.register struct from the proof", () => {
    const calldata = { a: [1n, 2n], b: [[3n, 4n], [5n, 6n]], c: [7n, 8n] } as const;
    const proof = { proof: {}, nullifier: "99", publicSignals: ["99", "1", "2", "777"], calldata };
    expect(registerArgs(proof, credential, 1_700_000_000n)).toEqual({
      nullifier: 99n,
      name: 777n,
      categories: 3n,
      expiry: 1_814_400_000n,
      timestamp: 1_700_000_000n,
      ...calldata,
    });
  });
});
