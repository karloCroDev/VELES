import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);

describe("circuits toolchain setup", () => {
  it("has circom compiler available", () => {
    const version = execFileSync("circom", ["--version"], { encoding: "utf8" });
    expect(version).toMatch(/circom compiler/i);
  });

  it("loads circomlib, circomlibjs, and snarkjs", async () => {
    const circomlibPkg = require.resolve("circomlib/package.json");
    expect(existsSync(circomlibPkg)).toBe(true);

    const snarkjs = await import("snarkjs");
    expect(snarkjs.groth16).toBeDefined();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const circomlibjs: any = await import("circomlibjs");
    const poseidon = await circomlibjs.buildPoseidon();
    expect(typeof poseidon).toBe("function");
  });
});
