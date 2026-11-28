import {
  formatUnits,
  parseUnits,
  type Account,
  type PublicClient,
  type TransactionReceipt,
  type WalletClient,
} from "viem";

export const MEURC_NAME = "Mock EURC" as const;
export const MEURC_SYMBOL = "mEURC" as const;
export const MEURC_DECIMALS = 6 as const;

/**
 * 1,000.000000 mEURC in 6-decimal base units (1,000 * 10^6).
 */
export const MEURC_FAUCET_AMOUNT = 1_000_000_000n;

/**
 * Standard deterministic contract address deployed by Anvil default account #0 at nonce 0.
 */
export const DEFAULT_ANVIL_MOCK_EURC_ADDRESS =
  "0x5FbDB2315678afecb367f032d93F642f64180aa3" as const;

export const mockEurcAbi = [
  {
    type: "constructor",
    inputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "name",
    inputs: [],
    outputs: [{ name: "", type: "string", internalType: "string" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "symbol",
    inputs: [],
    outputs: [{ name: "", type: "string", internalType: "string" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "decimals",
    inputs: [],
    outputs: [{ name: "", type: "uint8", internalType: "uint8" }],
    stateMutability: "pure",
  },
  {
    type: "function",
    name: "totalSupply",
    inputs: [],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "FAUCET_AMOUNT",
    inputs: [],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "balanceOf",
    inputs: [{ name: "account", type: "address", internalType: "address" }],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "transfer",
    inputs: [
      { name: "to", type: "address", internalType: "address" },
      { name: "value", type: "uint256", internalType: "uint256" },
    ],
    outputs: [{ name: "", type: "bool", internalType: "bool" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "allowance",
    inputs: [
      { name: "owner", type: "address", internalType: "address" },
      { name: "spender", type: "address", internalType: "address" },
    ],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "approve",
    inputs: [
      { name: "spender", type: "address", internalType: "address" },
      { name: "value", type: "uint256", internalType: "uint256" },
    ],
    outputs: [{ name: "", type: "bool", internalType: "bool" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "faucet",
    inputs: [],
    outputs: [{ name: "amount", type: "uint256", internalType: "uint256" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "mint",
    inputs: [
      { name: "to", type: "address", internalType: "address" },
      { name: "amount", type: "uint256", internalType: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "event",
    name: "FaucetClaimed",
    inputs: [
      {
        name: "recipient",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "amount",
        type: "uint256",
        indexed: false,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
  {
    type: "event",
    name: "Transfer",
    inputs: [
      { name: "from", type: "address", indexed: true, internalType: "address" },
      { name: "to", type: "address", indexed: true, internalType: "address" },
      {
        name: "value",
        type: "uint256",
        indexed: false,
        internalType: "uint256",
      },
    ],
    anonymous: false,
  },
] as const;

export function getConfiguredMockEurcAddress(): `0x${string}` {
  const configured =
    process.env.NEXT_PUBLIC_MOCK_EURC_ADDRESS ||
    process.env.MOCK_EURC_ADDRESS ||
    DEFAULT_ANVIL_MOCK_EURC_ADDRESS;
  return configured as `0x${string}`;
}

export function formatMeurcAmount(
  rawAmount: bigint,
  fractionDigits: number = 2
): string {
  const isNegative = rawAmount < 0n;
  const absAmount = isNegative ? -rawAmount : rawAmount;
  const formatted = formatUnits(absAmount, MEURC_DECIMALS);
  const [intPartRaw = "0", fracPartRaw = ""] = formatted.split(".");
  const intWithCommas = intPartRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  if (fractionDigits <= 0) {
    return `${isNegative ? "-" : ""}${intWithCommas}`;
  }

  const paddedFrac = fracPartRaw
    .padEnd(fractionDigits, "0")
    .slice(0, fractionDigits);
  return `${isNegative ? "-" : ""}${intWithCommas}.${paddedFrac}`;
}

export function formatMeurcDisplay(
  rawAmount: bigint,
  fractionDigits: number = 2
): string {
  return `${formatMeurcAmount(rawAmount, fractionDigits)} ${MEURC_SYMBOL}`;
}

export function parseMeurcAmount(humanAmount: string): bigint {
  const normalized = humanAmount.replace(/,/g, "").trim();
  return parseUnits(normalized, MEURC_DECIMALS);
}

export async function readOnChainMeurcBalance(params: {
  publicClient: PublicClient;
  tokenAddress: `0x${string}`;
  account: `0x${string}`;
}): Promise<bigint> {
  const { publicClient, tokenAddress, account } = params;
  return publicClient.readContract({
    address: tokenAddress,
    abi: mockEurcAbi,
    functionName: "balanceOf",
    args: [account],
  });
}

export async function claimOnChainMeurcFaucet(params: {
  walletClient: WalletClient;
  publicClient: PublicClient;
  tokenAddress: `0x${string}`;
  account: `0x${string}` | Account;
}): Promise<{
  txHash: `0x${string}`;
  receipt: TransactionReceipt;
  newBalance: bigint;
}> {
  const { walletClient, publicClient, tokenAddress, account } = params;
  const accountAddress =
    typeof account === "string" ? account : account.address;

  const txHash = await walletClient.writeContract({
    address: tokenAddress,
    abi: mockEurcAbi,
    functionName: "faucet",
    account,
    chain: walletClient.chain,
  });

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
  });

  const newBalance = await readOnChainMeurcBalance({
    publicClient,
    tokenAddress,
    account: accountAddress,
  });

  return {
    txHash,
    receipt,
    newBalance,
  };
}
