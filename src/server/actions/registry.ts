"use server";

import { cookies } from "next/headers";
import { toHex } from "viem";
import { jobMarketAbi } from "@/lib/job-market";
import { getJobMarketAddress, getPublicClient } from "@/server/chain";
import {
  issueOwnershipCredential,
  listIssuedOwnershipCredentials,
  type IssuedOwnershipCredential,
} from "@/server/registry";
import { SESSION_COOKIE_NAME } from "@/server/siwe-session";
import { toActionError, type ActionResult } from "./result";

async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function issueOwnershipCredentialAction(input: {
  owner: string;
  category: number;
  vinHash: string;
  criteria: string;
  expiry: number;
}): Promise<ActionResult<{ credential: IssuedOwnershipCredential }>> {
  try {
    return { ok: true, credential: await issueOwnershipCredential(await sessionToken(), input) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Issued Credentials plus the Registry public key JobMarket enforces (hex, for display). */
export async function getRegistryOverviewAction(): Promise<
  ActionResult<{ credentials: IssuedOwnershipCredential[]; registryKey: { ax: string; ay: string } }>
> {
  try {
    const credentials = await listIssuedOwnershipCredentials(await sessionToken());
    const client = getPublicClient();
    const address = getJobMarketAddress();
    const [ax, ay] = await Promise.all([
      client.readContract({ address, abi: jobMarketAbi, functionName: "registryAx" }),
      client.readContract({ address, abi: jobMarketAbi, functionName: "registryAy" }),
    ]);
    return { ok: true, credentials, registryKey: { ax: toHex(ax, { size: 32 }), ay: toHex(ay, { size: 32 }) } };
  } catch (err) {
    return toActionError(err);
  }
}
