import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { assessorRegistryAbi } from "@/lib/assessor-registry";
import { buildSiweMessageParams, createSiweNonceRecord, verifySiweAndCreateSession } from "@/server/siwe-session";
import { formatReputation, getAssessorReputation, getOwnAssessorReputation } from "@/server/reputation";
import { foundryArtifact, startAnvil } from "./helpers/anvil";

// Anvil #0 deploys and is DEFAULT_ADMIN, so it can stand in for JobMarket (JOB_MARKET role).
const DEPLOYER = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const ASSESSOR = privateKeyToAccount(generatePrivateKey());

let anvil: Awaited<ReturnType<typeof startAnvil>>;
let registry: `0x${string}`;

async function send(functionName: string, args: unknown[]) {
  const hash = await anvil.wallet(DEPLOYER).writeContract({
    address: registry,
    abi: foundryArtifact("AssessorRegistry").abi,
    functionName,
    args,
  } as never);
  await anvil.publicClient.waitForTransactionReceipt({ hash });
}

async function sessionToken(account: PrivateKeyAccount): Promise<string> {
  const { nonce, sessionId } = await createSiweNonceRecord();
  const { message } = buildSiweMessageParams({ address: account.address, chainId: 31337, nonce });
  const { token } = await verifySiweAndCreateSession({
    message,
    signature: await account.signMessage({ message }),
    expectedDomain: "localhost:3000",
    pendingSessionId: sessionId,
  });
  return token;
}

beforeAll(async () => {
  anvil = await startAnvil();
  const { abi, bytecode } = foundryArtifact("AssessorRegistry");
  const hash = await anvil.wallet(DEPLOYER).deployContract({
    abi,
    bytecode,
    // The verifier is never called here: counters do not need a registration proof.
    args: [DEPLOYER.address, 1n, 2n, DEPLOYER.address],
  });
  registry = (await anvil.publicClient.waitForTransactionReceipt({ hash })).contractAddress!;
  const role = await anvil.publicClient.readContract({ address: registry, abi: assessorRegistryAbi, functionName: "JOB_MARKET" });
  await send("grantRole", [role, DEPLOYER.address]);

  vi.stubEnv("CHAIN_ID", "31337");
  vi.stubEnv("ANVIL_RPC_URL", anvil.rpcUrl);
  vi.stubEnv("ASSESSOR_REGISTRY_ADDRESS", registry);
}, 60_000);

afterAll(() => {
  anvil?.stop();
  vi.unstubAllEnvs();
});

describe("Assessor reputation counters", () => {
  it("reads completedJobs, disputedJobs and missedJobs from AssessorRegistry", async () => {
    expect(await getAssessorReputation(ASSESSOR.address)).toEqual({ completedJobs: 0, disputedJobs: 0, missedJobs: 0 });

    await send("recordCompletedJob", [ASSESSOR.address]);
    await send("recordCompletedJob", [ASSESSOR.address]);
    await send("recordDisputedJob", [ASSESSOR.address]);
    await send("recordMissedJob", [ASSESSOR.address]);
    await send("recordMissedJob", [ASSESSOR.address]);
    await send("recordMissedJob", [ASSESSOR.address]);

    expect(await getAssessorReputation(ASSESSOR.address)).toEqual({ completedJobs: 2, disputedJobs: 1, missedJobs: 3 });
  });

  it("reads the session Assessor's own counters, null when signed out", async () => {
    expect(await getOwnAssessorReputation(null)).toBeNull();
    expect(await getOwnAssessorReputation(await sessionToken(ASSESSOR))).toEqual({
      completedJobs: 2,
      disputedJobs: 1,
      missedJobs: 3,
    });
  });

  it("formats counters for display", () => {
    expect(formatReputation({ completedJobs: 24, disputedJobs: 0, missedJobs: 1 })).toBe(
      "završeno 24 · sporovi 0 · propušteno 1"
    );
  });
});
