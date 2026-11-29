"use server";

import { getServerEddsaKeys, type ServerEddsaKeys } from "@/server/admin-settings";
import { sessionToken } from "@/server/siwe-session";
import { toActionError, type ActionResult } from "./result";

/**
 * Super Admin only: returns the server's currently configured Issuer & Registry EdDSA public keys
 * so `/admin/settings` can compare them with the on-chain keys and offer one-click sync.
 */
export async function getServerEddsaKeysAction(): Promise<ActionResult<{ keys: ServerEddsaKeys }>> {
  try {
    return { ok: true, keys: await getServerEddsaKeys(await sessionToken()) };
  } catch (err) {
    return toActionError(err);
  }
}
