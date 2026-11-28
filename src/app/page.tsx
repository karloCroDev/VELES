import {
  HowItWorks,
  LandingFooter,
  LandingHero,
  LandingNav,
  RoleCards,
} from "@/components/landing";

/** Public Landing page — Figma frame "Landing" (44:2111). */
export default function LandingPage() {
  return (
    <div className="flex min-h-screen w-full flex-col items-center bg-canvas">
      <LandingNav />
      <main className="flex w-full flex-1 flex-col items-center">
        <LandingHero />
        <RoleCards />
        <HowItWorks />
      </main>
      <LandingFooter />
    </div>
  );
}
