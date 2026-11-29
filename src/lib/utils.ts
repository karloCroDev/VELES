import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** UTC date in Croatian notation, e.g. "30. 6. 2027.". */
export function formatHrDate(date: Date): string {
  return `${date.getUTCDate()}. ${date.getUTCMonth() + 1}. ${date.getUTCFullYear()}.`;
}

/** Browser-readable IPFS gateway URL for a CID (`NEXT_PUBLIC_IPFS_GATEWAY_URL`, Pinata public gateway by default). */
export function ipfsGatewayUrl(cid: string): string {
  const base = process.env.NEXT_PUBLIC_IPFS_GATEWAY_URL || "https://gateway.pinata.cloud";
  return `${base.replace(/\/$/, "")}/ipfs/${cid}`;
}
