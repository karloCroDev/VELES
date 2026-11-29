import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCEPT_WINDOW_SECONDS, AUTO_RELEASE_WINDOW_SECONDS, REPORT_WINDOW_SECONDS, jobMarketAbi } from "@/lib/job-market";

type AbiEntry = { type: string; name?: string };

const compiled: AbiEntry[] = JSON.parse(readFileSync("contracts/out/JobMarket.sol/JobMarket.json", "utf8")).abi;

describe("jobMarketAbi", () => {
  it.each(jobMarketAbi.map((entry) => [`${entry.type} ${entry.name}`, entry] as const))(
    "%s matches the compiled JobMarket ABI",
    (_label, entry) => {
      // Strip `internalType`, which the hand-written ABI omits.
      const strip = (value: unknown): unknown =>
        JSON.parse(JSON.stringify(value, (key, v) => (key === "internalType" ? undefined : v)));
      const match = compiled.find((c) => c.type === entry.type && c.name === entry.name);
      expect(strip(match)).toEqual(strip(entry));
    },
  );

  it("covers the functions and events the Matcher, Assessor and expiry flows use", () => {
    const names = jobMarketAbi.map((entry) => entry.name);
    expect(names).toEqual(
      expect.arrayContaining(["MATCHER", "publishWave", "acceptJob", "expireJob", "WavePublished", "JobAccepted", "JobExpired"]),
    );
  });

  it("covers the report, payout, missed and dispute flows", () => {
    const names = jobMarketAbi.map((entry) => entry.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "submitReport",
        "confirmJob",
        "claimAutoRelease",
        "openDispute",
        "resolveDispute",
        "reclaimMissed",
        "feeBps",
        "treasury",
        "REPORT_WINDOW",
        "AUTO_RELEASE_WINDOW",
        "ReportSubmitted",
        "JobCompleted",
        "DisputeOpened",
        "JobReopened",
        "JobCancelled",
      ]),
    );
  });

  it("mirrors the on-chain demo windows", () => {
    // Values from GitHub issue #22: accept 5 min, report 3 min, auto-release 2 min.
    expect([ACCEPT_WINDOW_SECONDS, REPORT_WINDOW_SECONDS, AUTO_RELEASE_WINDOW_SECONDS]).toEqual([300, 180, 120]);
  });
});
