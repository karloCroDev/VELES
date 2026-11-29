"use client";

import * as React from "react";
import { MaterialIcon } from "@/components/ui";
import { decryptJobPayload, type JobPayload } from "@/lib/job-encryption";

/** Fetches the Client-encrypted description and photos from IPFS and decrypts them in the browser. */
export function DecryptedJobDescription({
  gatewayUrl,
  cid,
  descriptionKey,
}: {
  gatewayUrl: string;
  cid: string;
  descriptionKey: string;
}) {
  const [payload, setPayload] = React.useState<JobPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const response = await fetch(`${gatewayUrl.replace(/\/$/, "")}/ipfs/${cid}`);
      if (!response.ok) throw new Error(`IPFS gateway HTTP ${response.status}`);
      const decrypted = await decryptJobPayload(new Uint8Array(await response.arrayBuffer()), descriptionKey);
      if (!cancelled) setPayload(decrypted);
    })().catch((err) => {
      if (!cancelled) setError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
    };
  }, [gatewayUrl, cid, descriptionKey]);

  if (error) {
    return (
      <p role="alert" className="flex items-start gap-1 type-caption-sm text-accent-red">
        <MaterialIcon name="error" size="sm" className="mt-0.5" />
        Opis nije moguće dešifrirati: {error}
      </p>
    );
  }
  if (!payload) return <p className="type-body-xs text-mute">Dešifriram opis i slike…</p>;

  return (
    <>
      <p className="whitespace-pre-line type-body-sm text-body">{payload.description}</p>
      <ul className="flex w-full flex-wrap gap-2" aria-label="Fotografije štete">
        {payload.photos
          .filter((photo) => /^image\/(jpeg|png)$/.test(photo.type))
          .map((photo, i) => (
            <li key={i}>
              <img
                src={`data:${photo.type};base64,${photo.data}`}
                alt={`Fotografija štete ${i + 1}: ${photo.name}`}
                className="h-33 w-44 rounded-sm border border-hairline-soft object-cover"
              />
            </li>
          ))}
      </ul>
    </>
  );
}
