/**
 * Per-role sidebar navigation, mirroring the Figma "Sidebar" component variants
 * (Klijent / Procjenitelj / Super admin). Icons are Material Symbols ligatures.
 */
export type AppRole = "client" | "assessor" | "admin";

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  /** Optional counter shown on the right of the row. */
  count?: number;
  /** Extra path prefixes that should also mark this row active. */
  match?: string[];
}

export interface RoleNavConfig {
  role: AppRole;
  /** Breadcrumb root label shown in the Top Bar. */
  breadcrumbRoot: string;
  /** Wallet chip placeholder address shown before a wallet connects. */
  items: NavItem[];
  /** Primary CTA shown in the mobile nav header (optional). */
  mobileAction?: { label: string; href: string };
}

export const ROLE_NAV: Record<AppRole, RoleNavConfig> = {
  client: {
    role: "client",
    breadcrumbRoot: "Klijent",
    mobileAction: { label: "Objavi posao", href: "/client/jobs/new" },
    items: [
      { label: "Pregled", href: "/client", icon: "grid_view" },
      { label: "Moji poslovi", href: "/client/jobs", icon: "work", count: 4 },
      { label: "Objavi posao", href: "/client/jobs/new", icon: "add" },
      {
        label: "Certifikati vlasništva",
        href: "/client/credentials",
        icon: "verified_user",
        count: 1,
      },
      { label: "Izvještaji", href: "/client/reports", icon: "description", count: 2 },
      { label: "Obavijesti", href: "/client/notifications", icon: "notifications", count: 3 },
      { label: "Novčanik i prijava", href: "/client/wallet", icon: "account_balance_wallet" },
    ],
  },
  assessor: {
    role: "assessor",
    breadcrumbRoot: "Procjenitelj",
    items: [
      { label: "Pregled", href: "/assessor", icon: "grid_view" },
      { label: "Ponuđeni poslovi", href: "/assessor/offers", icon: "inbox", count: 3 },
      { label: "Moji poslovi", href: "/assessor/jobs", icon: "work", count: 2 },
      { label: "Izvještaji", href: "/assessor/reports", icon: "description" },
      { label: "Zarada", href: "/assessor/earnings", icon: "paid" },
      {
        label: "Moj certifikat",
        href: "/assessor/credential",
        icon: "verified_user",
        match: ["/assessor/apply", "/assessor/register"],
      },
      { label: "Novčanik i prijava", href: "/assessor/wallet", icon: "account_balance_wallet" },
    ],
  },
  admin: {
    role: "admin",
    breadcrumbRoot: "Super admin",
    items: [
      { label: "Pregled", href: "/admin", icon: "grid_view" },
      {
        label: "Zahtjevi procjenitelja",
        href: "/admin/applications",
        icon: "inbox",
        count: 4,
      },
      { label: "Procjenitelji", href: "/admin/assessors", icon: "group", count: 6 },
      { label: "Sporovi", href: "/admin/disputes", icon: "balance", count: 1 },
      { label: "Registar (simulacija)", href: "/admin/registry", icon: "account_balance" },
      { label: "Postavke platforme", href: "/admin/settings", icon: "tune" },
      { label: "Novčanik i prijava", href: "/admin/wallet", icon: "account_balance_wallet" },
    ],
  },
};

/** Longest-prefix match so `/client/jobs/new` activates "Objavi posao", not "Moji poslovi". */
export function getActiveNavHref(items: NavItem[], pathname: string): string | null {
  let best: { href: string; len: number } | null = null;
  for (const item of items) {
    for (const prefix of [item.href, ...(item.match ?? [])]) {
      const hit = pathname === prefix || pathname.startsWith(`${prefix}/`);
      if (hit && (!best || prefix.length > best.len)) {
        best = { href: item.href, len: prefix.length };
      }
    }
  }
  return best?.href ?? null;
}
