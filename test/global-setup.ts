import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Builds ZK artifacts once per checkout; suites that prove or deploy the verifier need them. */
export default function setup() {
  if (!existsSync("public/circuits/ownershipCredential.zkey")) {
    execFileSync("bash", ["circuits/build.sh"], { stdio: "inherit" });
  }
}
