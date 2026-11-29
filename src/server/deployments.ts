/**
 * Server-only deployment manifest loader reading `deployments/<network>.json` from disk.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  parseDeploymentManifest,
  type DeploymentManifest,
  type DeploymentNetwork,
} from "@/lib/deployments";

/** Loads `deployments/<network>.json` if present; returns `null` when the file does not exist. */
export async function loadDeploymentManifest(
  network: DeploymentNetwork,
  rootDir = process.cwd()
): Promise<DeploymentManifest | null> {
  const filePath = resolve(rootDir, "deployments", `${network}.json`);
  try {
    const raw = await readFile(filePath, "utf8");
    return parseDeploymentManifest(JSON.parse(raw));
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}
