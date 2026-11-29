import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { createPublicClient, createWalletClient, http, toHex, type Abi, type Hex, type PublicClient } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { foundry } from "viem/chains";

const ANVIL_BIN = [path.join(process.env.HOME ?? "", ".foundry/bin/anvil")].find(existsSync) ?? "anvil";

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") return reject(new Error("No free port"));
      server.close(() => resolve(address.port));
    });
  });
}

/** Starts an ephemeral Anvil node and returns viem clients bound to it. */
export async function startAnvil() {
  const port = await freePort();
  const rpcUrl = `http://127.0.0.1:${port}`;
  const proc: ChildProcessWithoutNullStreams = spawn(
    ANVIL_BIN,
    ["--port", String(port), "--host", "127.0.0.1", "--chain-id", "31337", "--silent"],
    { stdio: "pipe" }
  );
  const chain = { ...foundry, rpcUrls: { default: { http: [rpcUrl] } } };
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  for (let attempt = 0; ; attempt += 1) {
    try {
      await publicClient.getChainId();
      break;
    } catch (err) {
      if (attempt > 50) throw err;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const wallet = (account: PrivateKeyAccount) => createWalletClient({ account, chain, transport: http(rpcUrl) });
  return { rpcUrl, publicClient, wallet, stop: () => proc.kill() };
}

/** `JobMarket.jobCount` storage slot (`forge inspect JobMarket storageLayout`). */
const JOB_COUNT_SLOT = toHex(4, { size: 32 });

/**
 * Starts a fresh JobMarket's jobIds at a random base. Suites run in parallel on one database keyed by
 * `onChainJobId`, so jobIds 1, 2, … from separate Anvil nodes would otherwise share Job and wave rows.
 */
export async function offsetJobIds(anvil: { publicClient: PublicClient }, jobMarket: Hex) {
  const base = 1_000 + Math.floor(Math.random() * 900_000_000);
  await anvil.publicClient.request({
    method: "anvil_setStorageAt",
    params: [jobMarket, JOB_COUNT_SLOT, toHex(base, { size: 32 })],
  } as never);
}

/** Reads a compiled Foundry artifact from `contracts/out` (built by `forge build`). */
export function foundryArtifact(contract: string): { abi: Abi; bytecode: Hex } {
  const raw = JSON.parse(
    readFileSync(path.resolve("contracts/out", `${contract}.sol`, `${contract}.json`), "utf8")
  ) as { abi: Abi; bytecode: { object: Hex } };
  return { abi: raw.abi, bytecode: raw.bytecode.object };
}
