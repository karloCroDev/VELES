"use client";

import * as React from "react";
import Link from "next/link";
import { Callout } from "@/components/domain";
import { SIWE_SESSION_CHANGED_EVENT } from "@/components/siwe-auth-panel";
import { getViewerRolesAction } from "@/server/actions/auth";
import type { ViewerRoles } from "@/server/viewer";

/**
 * Super Admin screens stay viewable, but warn up front when the signed-in wallet cannot act:
 * every write is still checked on chain and in `requireSuperAdmin`.
 */
export function AdminAccessNotice() {
  const [roles, setRoles] = React.useState<ViewerRoles | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const load = () =>
      getViewerRolesAction()
        .then((r) => !cancelled && setRoles(r))
        .catch(() => !cancelled && setRoles(null));
    load();
    window.addEventListener(SIWE_SESSION_CHANGED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(SIWE_SESSION_CHANGED_EVENT, load);
    };
  }, []);

  if (!roles || roles.isSuperAdmin) return null;

  return (
    <div className="px-4 pt-4 md:px-8">
      {roles.address ? (
        <Callout tone="warning" title="Nemate ulogu SUPER_ADMIN">
          Prijavljena adresa nema ulogu SUPER_ADMIN. Možete pregledavati ekrane, ali ne i mijenjati podatke.
        </Callout>
      ) : (
        <Callout tone="info" title="Niste prijavljeni">
          Spojite novčanik s ulogom SUPER_ADMIN i prijavite se na stranici{" "}
          <Link href="/admin/wallet" className="font-semibold underline underline-offset-4">
            Novčanik i prijava
          </Link>
          .
        </Callout>
      )}
    </div>
  );
}
