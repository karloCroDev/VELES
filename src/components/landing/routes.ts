/** Entry points from the public Landing page into each role's app. */
export const LANDING_ROUTES = {
  client: "/client",
  assessor: "/assessor",
  superAdmin: "/admin",
  /** The mEURC faucet lives in the Client app until a dedicated faucet screen exists. */
  meurcFaucet: "/client",
  howItWorks: "/#kako-radi",
} as const;

export const HOW_IT_WORKS_SECTION_ID = "kako-radi";
export const ROLES_SECTION_ID = "uloge";

export const LANDING_NAV_LINKS = [
  { label: "Kako radi", href: LANDING_ROUTES.howItWorks },
  { label: "Za procjenitelje", href: LANDING_ROUTES.assessor },
  { label: "Za vlasnike vozila", href: LANDING_ROUTES.client },
  { label: "Sigurnost", href: LANDING_ROUTES.howItWorks },
] as const;

export const SEPOLIA_ETHERSCAN_URL = "https://sepolia.etherscan.io";
export const GITHUB_REPOSITORY_URL = "https://github.com/karloCroDev/VELES";
