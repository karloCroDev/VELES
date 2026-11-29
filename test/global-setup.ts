import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Builds ZK and Foundry artifacts once per checkout; suites that prove or deploy contracts need them. */
export default function setup() {
  const circuits = ["ownershipCredential", "assessorCredential"];
  if (circuits.some((name) => !existsSync(`public/circuits/${name}.zkey`))) {
    execFileSync("bash", ["circuits/build.sh"], { stdio: "inherit" });
  }
  const contracts = ["JobMarket", "AssessorRegistry"];
  if (contracts.some((name) => !existsSync(`contracts/out/${name}.sol/${name}.json`))) {
    execFileSync("pnpm", ["build:contracts"], { stdio: "inherit" });
  }
}
