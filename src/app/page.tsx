import {
  HowItWorks,
  LandingFooter,
  LandingHero,
  LandingNav,
  RoleCards,
} from "@/components/landing";
import { sessionToken } from "@/server/siwe-session";
import { getViewerRoles, viewerHomeHref } from "@/server/viewer";

/** Signed-in wallets get a direct link to their role's app; DB or chain trouble just hides it. */
async function loadAppHref(): Promise<string | undefined> {
  try {
    const roles = await getViewerRoles(await sessionToken());
    return roles.address ? viewerHomeHref(roles) : undefined;
  } catch {
    return undefined;
  }
}

/** Public Landing page — Figma frame "Landing" (44:2111). */
export default async function LandingPage() {
  return (
    <div className="flex min-h-screen w-full flex-col items-center bg-canvas">
      <LandingNav appHref={await loadAppHref()} />
      <main className="flex w-full flex-1 flex-col items-center">
        <LandingHero />
        <RoleCards />
        <HowItWorks />
      </main>
      <LandingFooter />
    </div>
  );
}
