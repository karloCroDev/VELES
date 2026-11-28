"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button, MaterialIcon } from "@/components/ui";
import { cn } from "@/lib/utils";
import { VelesLogo } from "./logo";
import { ROLE_NAV, type AppRole } from "./nav-config";
import { Sidebar } from "./sidebar";

/**
 * Role app shell.
 *
 * Desktop (≥1024px, Figma 1440 frames): 240px Sidebar + main panel (surface/doc, hairline border,
 * 8px radius, 8px gutter). Mobile (Figma "Mobile 480" frames): "mobile nav" header with menu
 * button, brand and an optional primary CTA; the Sidebar opens as a 300px drawer over a 40% scrim.
 *
 * Pages render their own <TopBar> as the first child, followed by <PageContent>.
 */
export function AppShell({ role, children }: { role: AppRole; children: React.ReactNode }) {
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const pathname = usePathname();
  const { mobileAction } = ROLE_NAV[role];

  React.useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  return (
    <div className="min-h-screen bg-canvas lg:flex">
      {/* Desktop sidebar */}
      <div className="sticky top-0 hidden h-screen shrink-0 py-2 lg:block">
        <Sidebar role={role} />
      </div>

      {/* Mobile nav */}
      <div className="sticky top-0 z-30 flex min-h-14 items-center gap-2 border-b border-hairline-soft bg-canvas px-4 py-2 lg:hidden">
        <button
          type="button"
          aria-label="Otvori izbornik"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
          className="flex size-11 cursor-pointer items-center justify-center rounded-md text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]"
        >
          <MaterialIcon name="menu" size="md" />
        </button>
        <Link href="/" className="flex flex-1 items-center gap-2">
          <VelesLogo />
          <span className="type-body-sm-strong text-ink">Veles</span>
        </Link>
        {mobileAction ? (
          <Button asChild>
            <Link href={mobileAction.href}>{mobileAction.label}</Link>
          </Button>
        ) : null}
      </div>

      {/* Mobile drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigacija">
          <button
            type="button"
            aria-label="Zatvori izbornik"
            className="absolute inset-0 bg-[#000]/40"
            onClick={() => setDrawerOpen(false)}
          />
          <Sidebar
            role={role}
            className="relative h-full w-[300px] max-w-[85vw] border border-hairline"
            onNavigate={() => setDrawerOpen(false)}
            brandAccessory={
              <button
                type="button"
                aria-label="Zatvori izbornik"
                onClick={() => setDrawerOpen(false)}
                className="flex size-8 cursor-pointer items-center justify-center rounded-md text-ink"
              >
                <MaterialIcon name="close" size="sm" />
              </button>
            }
          />
        </div>
      ) : null}

      {/* Main panel */}
      <main className="min-w-0 flex-1 lg:py-2 lg:pr-2">
        <div className="flex min-h-[calc(100vh-56px)] flex-col overflow-hidden bg-surface-doc lg:min-h-[calc(100vh-16px)] lg:rounded-lg lg:border lg:border-hairline">
          {children}
        </div>
      </main>
    </div>
  );
}

/** Content area of the main panel: 32px horizontal / 24px vertical padding, 24px gap (Figma "content"). */
export function PageContent({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex w-full flex-col gap-6 px-4 py-6 md:px-8", className)}>
      {children}
    </div>
  );
}
