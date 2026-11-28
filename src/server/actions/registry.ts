"use server";

import { cookies } from "next/headers";
import {
  claimOwnershipCredentials,
  getOnChainRegistryKey,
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
  clientAddress: string;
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
    return { ok: true, credentials, registryKey: await getOnChainRegistryKey() };
  } catch (err) {
    return toActionError(err);
  }
}

/** Called once the Client's browser has downloaded their Credentials. */
export async function claimOwnershipCredentialsAction(): Promise<ActionResult<object>> {
  try {
    await claimOwnershipCredentials(await sessionToken());
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
