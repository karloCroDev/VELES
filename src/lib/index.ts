// Shared domain types, contract ABIs, and cryptographic helpers.
export const VELES_PROJECT_NAME = "VELES";

export { cn } from "./utils";
export { designTokens, type DesignTokens } from "./design-tokens";
export {
  clientJobIntakeSchema,
  type ClientJobIntakeValues,
} from "./schemas";
export {
  ANVIL_CHAIN_ID,
  ANVIL_DEFAULT_RPC_URL,
  SEPOLIA_CHAIN_ID,
  SEPOLIA_DEFAULT_RPC_URL,
  SUPPORTED_CHAINS,
  buildSiweMessageParams,
  createVelesWagmiConfig,
  formatWalletAddress,
  getChainMetadata,
  isSupportedChainId,
  normalizeWalletAddress,
  wagmiConfig,
  type ChainMetadata,
  type SiweMessageBuildResult,
  type SupportedChainId,
} from "./web3-config";
export {
  DEFAULT_ANVIL_MOCK_EURC_ADDRESS,
  MEURC_DECIMALS,
  MEURC_FAUCET_AMOUNT,
  MEURC_NAME,
  MEURC_SYMBOL,
  claimOnChainMeurcFaucet,
  formatMeurcAmount,
  formatMeurcDisplay,
  getConfiguredMockEurcAddress,
  mockEurcAbi,
  parseMeurcAmount,
  readOnChainMeurcBalance,
} from "./meurc";
