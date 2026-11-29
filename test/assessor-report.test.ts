import { describe, expect, it } from "vitest";
import { keccak256 } from "viem";
import { decryptReportPdf } from "@/lib/job-encryption";
import { encryptReportFile, escrowPayout, reportPhase, reportTxErrorMessage } from "@/components/assessor/logic";

describe("Assessment Report phase", () => {
  const assigned = { status: "ASSIGNED" as const, reportDeadline: 1_000, reportSubmittedAt: 0 };

  it("lets the Assessor submit until the second before reportDeadline", () => {
    expect(reportPhase(assigned, 820)).toEqual({ phase: "submit", secondsLeft: 180 });
    expect(reportPhase(assigned, 999)).toEqual({ phase: "submit", secondsLeft: 1 });
  });

  it("closes submission at the reportDeadline second", () => {
    expect(reportPhase(assigned, 1_000)).toEqual({ phase: "missed", secondsLeft: 0 });
  });

  const submitted = { status: "REPORT_SUBMITTED" as const, reportDeadline: 1_000, reportSubmittedAt: 900 };

  it("counts down the auto-release window after submission", () => {
    expect(reportPhase(submitted, 950)).toEqual({ phase: "awaitingClient", secondsLeft: 70 });
  });

  it("offers claimAutoRelease from the window's last second on", () => {
    expect(reportPhase(submitted, 1_020)).toEqual({ phase: "claimable", secondsLeft: 0 });
    expect(reportPhase(submitted, 5_000)).toEqual({ phase: "claimable", secondsLeft: 0 });
  });

  it("uses a custom on-chain autoReleaseWindow when provided", () => {
    // 72 h production window = 259_200 seconds
    expect(reportPhase(submitted, 1_500, 259_200)).toEqual({ phase: "awaitingClient", secondsLeft: 258_600 });
    expect(reportPhase(submitted, 900 + 259_199, 259_200)).toEqual({ phase: "awaitingClient", secondsLeft: 1 });
    expect(reportPhase(submitted, 900 + 259_200, 259_200)).toEqual({ phase: "claimable", secondsLeft: 0 });
  });

  it("maps final statuses without a countdown", () => {
    expect(reportPhase({ ...submitted, status: "COMPLETED" }, 5_000)).toEqual({ phase: "completed", secondsLeft: 0 });
    expect(reportPhase({ ...submitted, status: "DISPUTED" }, 950)).toEqual({ phase: "disputed", secondsLeft: 0 });
    expect(reportPhase({ ...assigned, status: "CANCELLED" }, 950)).toEqual({ phase: "closed", secondsLeft: 0 });
  });
});

describe("Assessor payout from the escrowed price", () => {
  it("splits 90/10 like JobMarket, rounding the fee down in base units", () => {
    expect(escrowPayout("100000000", 1000)).toEqual({ gross: 100, fee: 10, net: 90 });
    // 0.000015 mEURC: fee floors to 0.000001, the Assessor keeps 0.000014.
    expect(escrowPayout("15", 1000)).toEqual({ gross: 0.000015, fee: 0.000001, net: 0.000014 });
  });

  it("uses the on-chain feeBps", () => {
    expect(escrowPayout("100000000", 250)).toEqual({ gross: 100, fee: 2.5, net: 97.5 });
  });
});

describe("submitReport / claimAutoRelease reverts", () => {
  it("explains a decoded JobMarket revert in Croatian", () => {
    expect(reportTxErrorMessage(new Error('The contract function "submitReport" reverted. Error: ReportWindowClosed()'))).toBe(
      "Rok za predaju izvještaja je istekao."
    );
    expect(reportTxErrorMessage(new Error("Error: AutoReleaseWindowOpen()"))).toBe(
      "Klijent još može potvrditi ili otvoriti spor. Pokušajte nakon isteka roka."
    );
  });

  it("passes other errors through", () => {
    expect(reportTxErrorMessage(new Error("User rejected the request."))).toBe("User rejected the request.");
  });
});

describe("Assessment Report encryption", () => {
  it("seals the PDF so the Client and Super Admin decryptor returns the same bytes", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.7 izvjestaj");
    // No MIME type: browsers can leave it empty for a ".pdf" file.
    const encrypted = await encryptReportFile(new File([bytes], "Izvjestaj.pdf", { type: "" }));
    expect(encrypted.reportHash).toBe(keccak256(encrypted.ciphertext));
    expect(await decryptReportPdf(encrypted.ciphertext, encrypted.key)).toEqual(bytes);
  });
});
