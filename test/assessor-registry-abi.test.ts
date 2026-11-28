import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assessorRegistryAbi } from "@/lib/assessor-registry";

type AbiEntry = { type: string; name?: string };

const compiled: AbiEntry[] = JSON.parse(
  readFileSync("contracts/out/AssessorRegistry.sol/AssessorRegistry.json", "utf8"),
).abi;

describe("assessorRegistryAbi", () => {
  it.each(assessorRegistryAbi.map((entry) => [`${entry.type} ${entry.name}`, entry] as const))(
    "%s matches the compiled AssessorRegistry ABI",
    (_label, entry) => {
      // Strip `internalType`, which the hand-written ABI omits.
      const strip = (value: unknown): unknown =>
        JSON.parse(JSON.stringify(value, (key, v) => (key === "internalType" ? undefined : v)));
      const match = compiled.find((c) => c.type === entry.type && c.name === entry.name);
      expect(strip(match)).toEqual(strip(entry));
    },
  );

  it("covers the functions and events the Matcher and Assessor flows use", () => {
    const names = assessorRegistryAbi.map((entry) => entry.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "register",
        "isEligible",
        "getAssessor",
        "revokeAssessor",
        "AssessorRegistered",
        "AssessorRevoked",
      ]),
    );
  });
});
