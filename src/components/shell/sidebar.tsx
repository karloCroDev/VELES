"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MaterialIcon } from "@/components/ui";
import { cn } from "@/lib/utils";
import { VelesBrand } from "./logo";
import { ROLE_NAV, getActiveNavHref, type AppRole, type NavItem } from "./nav-config";
import { ThemeSwitch } from "./theme-switch";
import { WalletChip } from "./wallet-chip";

/** Figma "Nav Item" (28:258): 36px row; the active row lifts to a white card with a hairline border. */
function NavRow({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 w-full shrink-0 items-center gap-2 rounded-md border px-3 py-2 type-body-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]",
        active
          ? "border-hairline bg-surface-card text-ink"
          : "border-transparent text-body hover:bg-surface-soft"
      )}
    >
      <MaterialIcon name={item.icon} size="sm" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.count !== undefined ? (
        <span className="type-caption-sm text-body">{item.count}</span>
      ) : null}
    </Link>
  );
}

export interface SidebarProps {
  role: AppRole;
  className?: string;
  /** Rendered next to the brand (e.g. the drawer close button on mobile). */
  brandAccessory?: React.ReactNode;
  onNavigate?: () => void;
}

/** Figma "Sidebar" (31:601): brand, search, role nav with counters, theme switch, help, wallet. */
export function Sidebar({ role, className, brandAccessory, onNavigate }: SidebarProps) {
  const pathname = usePathname() ?? "";
  const { items } = ROLE_NAV[role];
  const activeHref = getActiveNavHref(items, pathname);

  return (
    <nav
      aria-label="Glavna navigacija"
      className={cn("flex h-full w-60 flex-col gap-1 bg-canvas px-3 py-4", className)}
    >
      <div className="flex items-center gap-2 px-2 py-1">
        <Link href="/" className="flex-1" onClick={onNavigate}>
          <VelesBrand />
        </Link>
        {brandAccessory}
      </div>
      <div className="h-2 shrink-0" />
      <label className="flex h-9 w-full shrink-0 items-center gap-2 rounded-md border border-hairline bg-surface-card px-3 py-2 focus-within:ring-2 focus-within:ring-[rgba(59,130,246,0.5)]">
        <MaterialIcon name="search" size="sm" className="text-mute" />
        <span className="sr-only">Pretraži</span>
        <input
          type="search"
          placeholder="Pretraži"
          className="type-body-md min-w-0 flex-1 bg-transparent text-ink placeholder:text-mute focus:outline-none"
        />
      </label>
      <div className="h-2 shrink-0" />
      {items.map((item) => (
        <NavRow
          key={item.href}
          item={item}
          active={item.href === activeHref}
          onNavigate={onNavigate}
        />
      ))}
      <div className="min-h-4 flex-1" />
      <ThemeSwitch />
      <Link
        href="/#kako-radi"
        onClick={onNavigate}
        className="flex h-9 w-full shrink-0 items-center gap-2 rounded-md px-3 py-2 type-body-xs text-body hover:bg-surface-soft"
      >
        <MaterialIcon name="open_in_new" size="sm" />
        <span className="flex-1">Kako radi Veles</span>
      </Link>
      <div className="h-px w-full shrink-0 bg-hairline-soft" />
      <WalletChip />
    </nav>
  );
}
