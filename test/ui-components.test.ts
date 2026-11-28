import { describe, expect, it } from "vitest";
import { clientJobIntakeSchema, cn, designTokens } from "@/lib";
import {
  alertVariants,
  badgeVariants,
  buttonVariants,
  cardVariants,
  materialIconVariants,
  tabsTriggerVariants,
} from "@/components/ui";

describe("DESIGN.md tokens & shadcn UI component variants", () => {
  it("exposes exact DESIGN.md color, radius, and spacing tokens", () => {
    expect(designTokens.colors.primary).toBe("#f7a501");
    expect(designTokens.colors.primaryPressed).toBe("#dd9001");
    expect(designTokens.colors.canvas).toBe("#eeefe9");
    expect(designTokens.colors.ink).toBe("#23251d");
    expect(designTokens.colors.body).toBe("#4d4f46");
    expect(designTokens.colors.surfaceCard).toBe("#ffffff");
    expect(designTokens.colors.surfaceDoc).toBe("#fcfcfa");
    expect(designTokens.colors.surfaceDark).toBe("#23251d");
    expect(designTokens.colors.hairline).toBe("#bfc1b7");
    expect(designTokens.rounded.md).toBe("6px");
    expect(designTokens.spacing.section).toBe("80px");
  });

  it("merges Tailwind classes with cn()", () => {
    expect(cn("bg-canvas px-4", "px-6")).toBe("bg-canvas px-6");
  });

  it("builds DESIGN.md button, card, badge, tab, alert, and MaterialIcon classes", () => {
    const primaryBtn = buttonVariants({ variant: "primary", size: "default" });
    expect(primaryBtn).toContain("bg-primary");
    expect(primaryBtn).toContain("text-on-primary");
    expect(primaryBtn).toContain("rounded-[6px]");

    const productCard = cardVariants({ variant: "product" });
    expect(productCard).toContain("bg-surface-card");
    expect(productCard).toContain("border-hairline");
    expect(productCard).toContain("shadow-none");

    const docCard = cardVariants({ variant: "doc" });
    expect(docCard).toContain("bg-surface-doc");

    const promoBadge = badgeVariants({ variant: "promo" });
    expect(promoBadge).toContain("bg-accent-blue-soft");
    expect(promoBadge).toContain("text-link-blue");

    const pillTab = tabsTriggerVariants({ variant: "pill" });
    expect(pillTab).toContain("rounded-full");
    expect(pillTab).toContain("data-[state=active]:bg-ink");

    const greenBanner = alertVariants({ variant: "green" });
    expect(greenBanner).toContain("bg-accent-green-soft");

    const symbolIcon = materialIconVariants({ family: "symbols", size: "md" });
    expect(symbolIcon).toContain("material-symbols-outlined");
    expect(symbolIcon).toContain("text-[20px]");
  });

  it("validates Client Job intake payloads with clientJobIntakeSchema (React Hook Form + Zod)", () => {
    const valid = clientJobIntakeSchema.safeParse({
      assetCategory: "vessel",
      escrowAmountMeurc: "1200.00",
      incidentLatitude: "43.5081",
      incidentLongitude: "16.4402",
      damageNotes: "Marina Split hull inspection requested after pier impact.",
      attachRegistryCredentialProof: true,
      autoTriggerMatcher: true,
    });
    expect(valid.success).toBe(true);

    const invalidEscrow = clientJobIntakeSchema.safeParse({
      assetCategory: "vehicle",
      escrowAmountMeurc: "10",
      incidentLatitude: "45.8150",
      incidentLongitude: "15.9819",
      damageNotes: "Short",
      attachRegistryCredentialProof: true,
      autoTriggerMatcher: false,
    });
    expect(invalidEscrow.success).toBe(false);
  });
});
