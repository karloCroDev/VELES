/**
 * Canonical design tokens extracted from hackathon-design-web-3/DESIGN.md
 * (PostHog-inspired warm cream engineering sketchbook system).
 */
export const designTokens = {
  colors: {
    primary: "#f7a501",
    primaryPressed: "#dd9001",
    primaryActive: "#b17816",
    onPrimary: "#23251d",
    ink: "#23251d",
    body: "#4d4f46",
    charcoal: "#33342d",
    mute: "#6c6e63",
    ash: "#9b9c92",
    stone: "#b6b7af",
    hairline: "#bfc1b7",
    hairlineSoft: "#dcdfd2",
    onDark: "#ffffff",
    canvas: "#eeefe9",
    surfaceSoft: "#e5e7e0",
    surfaceCard: "#ffffff",
    surfaceDoc: "#fcfcfa",
    surfaceDark: "#23251d",
    linkBlue: "#1d4ed8",
    linkTeal: "#1078a3",
    accentBlue: "#2c84e0",
    accentBlueSoft: "#dceaf6",
    accentRed: "#cd4239",
    accentRedSoft: "#f7d6d3",
    accentGreen: "#2c8c66",
    accentGreenSoft: "#d9eddf",
    accentPurple: "#7c44a6",
    accentPurpleSoft: "#e7d8ee",
    focusRing: "rgba(59,130,246,0.5)",
  },
  rounded: {
    none: "0px",
    xs: "2px",
    sm: "4px",
    md: "6px",
    lg: "8px",
    full: "9999px",
  },
  spacing: {
    xxs: "2px",
    xs: "4px",
    sm: "8px",
    md: "12px",
    lg: "16px",
    xl: "24px",
    xxl: "32px",
    section: "80px",
  },
  typography: {
    fontSans: "IBM Plex Sans Variable",
    fontMono: "Source Code Pro",
  },
} as const;

export type DesignTokens = typeof designTokens;
