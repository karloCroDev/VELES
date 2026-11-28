# VELES (ProcjenaLink)

Single-repository **Next.js + Foundry + Circom** setup for **ProcjenaLink (VELES)** — Web3 platform for certified vehicle/vessel damage assessment on Ethereum Sepolia.

See [GLOSSARY.md](./GLOSSARY.md) for canonical domain terminology and [docs/adr/0001-unified-nextjs-single-repo.md](./docs/adr/0001-unified-nextjs-single-repo.md) for the architectural overview.

## Structure

- `src/app` — Next.js App Router UI pages and backend Route Handlers (`src/app/api/*`)
- `src/server` — Server-only modules (Prisma PostgreSQL client, SIWE auth, on-chain receipt verification, Matcher, EdDSA signers)
- `src/lib` — Shared TypeScript domain types, contract ABIs, and cryptographic helpers
- `prisma` — Prisma ORM schema (`prisma/schema.prisma`) for PostgreSQL
- `circuits` — Circom Groth16 circuits (`circomlib`, `snarkjs`, `circomlibjs`)
- `contracts` — Foundry smart contracts (`forge-std`, `openzeppelin-contracts`)
- `test` — Unified Vitest test suite for API routes, server modules, and ZK circuits

## Prerequisites

- Node.js >= 20, pnpm
- PostgreSQL database (`DATABASE_URL`)
- Foundry (`forge`, `anvil`, `cast` — typically in `~/.foundry/bin`)
- `circom` >= 2.2.0

## Scripts

```bash
pnpm install        # Install dependencies
pnpm db:generate    # Generate Prisma client
pnpm build          # Generate Prisma client, build Next.js app, and compile Foundry contracts
pnpm test           # Run Vitest (API + circuits) and Foundry contract tests
pnpm typecheck      # Type-check TypeScript across src/ and test/
pnpm dev            # Start unified Next.js frontend and API server
```
