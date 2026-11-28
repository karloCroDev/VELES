"use server";

import type { z } from "zod";
import type { RegistryPublicKey } from "@/lib/ownership-credential";
import {
  claimOwnershipCredentials,
  getOnChainRegistryKey,
  issueOwnershipCredential,
  listIssuedOwnershipCredentials,
  type IssuedOwnershipCredential,
  type issueSchema,
} from "@/server/registry";
import { sessionToken } from "@/server/siwe-session";
import { toActionError, type ActionResult } from "./result";

export async function issueOwnershipCredentialAction(
  input: z.input<typeof issueSchema>
): Promise<ActionResult<{ credential: IssuedOwnershipCredential }>> {
  try {
    return { ok: true, credential: await issueOwnershipCredential(await sessionToken(), input) };
  } catch (err) {
    return toActionError(err);
  }
}

/** Issued Credentials plus the Registry public key JobMarket enforces (hex, for display). */
export async function getRegistryOverviewAction(): Promise<
  ActionResult<{ credentials: IssuedOwnershipCredential[]; registryKey: RegistryPublicKey }>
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
