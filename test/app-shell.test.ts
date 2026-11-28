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
