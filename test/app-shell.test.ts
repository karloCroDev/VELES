import { describe, expect, it } from "vitest";
import { ROLE_NAV, getActiveNavHref } from "@/components/shell/nav-config";
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "@/components/shell/theme-script";

describe("app shell navigation", () => {
  it("activates the longest matching nav prefix", () => {
    const items = ROLE_NAV.client.items;
    expect(getActiveNavHref(items, "/client/jobs")).toBe("/client/jobs");
    expect(getActiveNavHref(items, "/client/jobs/new")).toBe("/client/jobs/new");
    expect(getActiveNavHref(items, "/client/jobs/1042")).toBe("/client/jobs");
    expect(getActiveNavHref(items, "/client")).toBe("/client");
  });

  it("honours extra match prefixes", () => {
    expect(getActiveNavHref(ROLE_NAV.assessor.items, "/assessor/apply")).toBe("/assessor/credential");
  });

  it("returns null when nothing matches", () => {
    expect(getActiveNavHref(ROLE_NAV.admin.items, "/client/jobs")).toBeNull();
  });

  it("theme init script reads the shared storage key", () => {
    expect(THEME_INIT_SCRIPT).toContain(THEME_STORAGE_KEY);
  });
});

describe("asset category bit order", () => {
  it("matches the Figma Category Tile order (bit 0 = osobni automobil … bit 13 = plovilo u gradnji)", async () => {
    const { ASSET_CATEGORIES } = await import("@/components/domain");
    expect(ASSET_CATEGORIES.map((c) => c.bit)).toEqual([...Array(14).keys()]);
    expect(ASSET_CATEGORIES.filter((c) => c.group === "Vozila")).toHaveLength(7);
    const mask3 = ASSET_CATEGORIES.filter((c) => (3 & (1 << c.bit)) !== 0).map((c) => c.pluralLabel);
    expect(mask3).toEqual(["Osobni automobili", "Teretna vozila"]);
    expect(ASSET_CATEGORIES[12].pluralLabel).toBe("Ribarski i radni brodovi");
  });
});
