# VELES (ProcjenaLink)

Monorepo setup for **ProcjenaLink (VELES)** — Web3 platform for certified vehicle/vessel damage assessment on Ethereum Sepolia.

## Structure

- `packages/shared` (`@veles/shared`) — Shared TypeScript types, contract ABIs, and crypto helpers
- `circuits` (`@veles/circuits`) — Circom Groth16 circuits (`circomlib`, `snarkjs`, `circomlibjs`)
- `contracts` — Foundry smart contracts (`forge-std`, `openzeppelin-contracts`)
- `backend` (`@veles/backend`) — Node/TypeScript API, SIWE auth, on-chain listener, matcher, EdDSA signer, SQLite
- `frontend` (`@veles/frontend`) — Next.js App Router, Tailwind CSS, RainbowKit, wagmi/viem, browser `snarkjs`

## Prerequisites

- Node.js >= 20, pnpm
- Foundry (`forge`, `anvil`, `cast` — typically in `~/.foundry/bin`)
- `circom` >= 2.2.0

## Scripts

```bash
pnpm install        # Install workspace dependencies
pnpm build          # Build shared, backend, frontend, and contracts
pnpm test           # Run circuits, contracts (Foundry), and backend tests
pnpm typecheck      # Type-check all TypeScript packages
pnpm dev            # Run backend and frontend in parallel
```
