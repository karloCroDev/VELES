import { describe, expect, it } from "vitest";
import { assessorHomeHref, getViewerRoles, toAssessorStatus, viewerHomeHref, type ViewerRoles } from "@/server/viewer";

const ADDRESS = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const roles = (r: Partial<ViewerRoles>): ViewerRoles => ({ address: ADDRESS, isSuperAdmin: false, assessorStatus: "none", ...r });

describe("viewer roles", () => {
  it("maps the latest application and registration to an onboarding status", () => {
    expect(toAssessorStatus(null, false)).toBe("none");
    expect(toAssessorStatus("REJECTED", false)).toBe("none");
    expect(toAssessorStatus("PENDING", false)).toBe("pending");
    expect(toAssessorStatus("APPROVED", false)).toBe("approved");
    expect(toAssessorStatus("APPROVED", true)).toBe("registered");
  });

  it("routes the Assessor to their onboarding step", () => {
    expect(assessorHomeHref(roles({ address: null }))).toBe("/assessor/wallet");
    expect(assessorHomeHref(roles({}))).toBe("/assessor/apply");
    expect(assessorHomeHref(roles({ assessorStatus: "pending" }))).toBe("/assessor/register");
    expect(assessorHomeHref(roles({ assessorStatus: "approved" }))).toBe("/assessor/register");
    expect(assessorHomeHref(roles({ assessorStatus: "registered" }))).toBe("/assessor/offers");
  });

  it("prefers Super Admin, then Assessor, then Client", () => {
    expect(viewerHomeHref(roles({ isSuperAdmin: true, assessorStatus: "registered" }))).toBe("/admin");
    expect(viewerHomeHref(roles({ assessorStatus: "pending" }))).toBe("/assessor/register");
    expect(viewerHomeHref(roles({}))).toBe("/client");
  });

  it("treats a missing or forged session as signed out", async () => {
    expect(await getViewerRoles(null)).toEqual({ address: null, isSuperAdmin: false, assessorStatus: "none" });
    expect(await getViewerRoles("forged.token")).toEqual({ address: null, isSuperAdmin: false, assessorStatus: "none" });
  });
});
