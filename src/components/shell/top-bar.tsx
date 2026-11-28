import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface Crumb {
  label: string;
  href?: string;
}

export interface TopBarProps {
  /** Breadcrumb trail; the last crumb renders in ink as the current page. */
  breadcrumb: Crumb[];
  /**
   * Right-aligned actions. Per Figma "Top Bar" (31:602): at most one secondary and one
   * primary (yellow) Button — one primary per fold.
   */
  actions?: React.ReactNode;
  className?: string;
}

/** Figma "Top Bar" (31:602): 56px bar at the top of the main panel. */
export function TopBar({ breadcrumb, actions, className }: TopBarProps) {
  return (
    <header
      className={cn(
        "flex min-h-14 w-full shrink-0 flex-wrap items-center gap-2 border-b border-hairline-soft bg-surface-doc px-4 py-2 md:px-6",
        className
      )}
    >
      <nav
        aria-label="Putanja"
        className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden whitespace-nowrap type-body-xs"
      >
        {breadcrumb.map((crumb, i) => {
          const last = i === breadcrumb.length - 1;
          return (
            <React.Fragment key={`${crumb.label}-${i}`}>
              {i > 0 ? <span className="text-mute">/</span> : null}
              {crumb.href && !last ? (
                <Link href={crumb.href} className="truncate text-mute hover:text-ink">
                  {crumb.label}
                </Link>
              ) : (
                <span
                  className={cn("truncate", last ? "text-ink" : "text-mute")}
                  aria-current={last ? "page" : undefined}
                >
                  {crumb.label}
                </span>
              )}
            </React.Fragment>
          );
        })}
      </nav>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}
