# AGENTS.md

## Context Pointers

- **[GLOSSARY.md](./GLOSSARY.md)** — Canonical domain vocabulary (`Client`, `Assessor`, `Issuer`, `Registry`, `Matcher`, `Super Admin`, `mEURC`, `Credential`, `Job`, `Assessment Report`) and forbidden synonyms. Read before naming database models, API payloads, Solidity contracts, or UI components.
- **[docs/adr/0001-unified-nextjs-single-repo.md](./docs/adr/0001-unified-nextjs-single-repo.md)** — Architectural decision record for the unified Next.js single-repo layout, request-driven `viem` receipt verification, and ZK artifact pipeline. Read before modifying chain-sync flows, adding backend services, or changing build outputs.

## Tech Stack

- **Application & API**: Next.js 15 (App Router), React 19, TypeScript 5.9 (strict mode, ESM `"type": "module"`), Tailwind CSS v4 (`@import "tailwindcss";` via `@tailwindcss/postcss`).
- **Database**: PostgreSQL with Prisma ORM (`@prisma/client` v6).
- **Web3 & Auth**: `viem`, `wagmi`, RainbowKit, `ethers` v6, `siwe` (Sign-In with Ethereum), `@openzeppelin/merkle-tree`, `zod`, `resend`.
- **Smart Contracts**: Foundry (`forge`, `anvil`, `cast`), Solidity `0.8.28` (`evm_version = "cancun"`), OpenZeppelin Contracts, `forge-std`.
- **Zero-Knowledge Circuits**: Circom `>= 2.2.0` (Groth16), `snarkjs`, `circomlib`, `circomlibjs` (Poseidon, BabyJubJub EdDSA), `ffjavascript`.
- **Testing**: Vitest (`node` environment, 30s timeout) for TypeScript/API/ZK suites; Foundry (`forge test`) for Solidity contracts.

## Folder Structure

- `src/app/` — Next.js App Router pages, layouts (`lang="hr"`), and backend Route Handlers (`src/app/api/<route>/route.ts`).
- `src/server/` — Server-only modules: Prisma singleton (`db.ts`), Server Actions (`src/server/actions/*.ts`), SIWE session management, on-demand RPC receipt verification, `Matcher` execution, and EdDSA signing.
- `src/lib/` — Shared domain types, contract ABIs, and cryptographic helpers exposed to both client and server (`@/lib`).
- `src/types/` — Ambient TypeScript declarations (`zk.d.ts` for untyped ZK packages).
- `prisma/` — Prisma schema (`schema.prisma`) defining `Session`, `Assessor`, `AssessorApplication`, `Job`, `JobWave`, `JobInvite`, and `OwnershipCredential`. Address columns hold EIP-55 checksummed addresses (viem `getAddress`).
- `circuits/src/` — Circom circuit sources (`.circom`). Compile browser proving artifacts (`.wasm`, `.zkey`, verification keys) into `public/circuits/` and Solidity verifiers into `contracts/src/`.
- `public/circuits/` — Static ZK proving artifacts served to the browser.
- `contracts/` — Foundry project (`foundry.toml`, `src/`, `test/*.t.sol`, `script/`). Excluded from `tsconfig.json`.
- `test/` — Unified Vitest test suite (`test/**/*.test.ts`) for Route Handlers, server logic, and circuit proofs.

## Build, Test & Database Commands

Use `pnpm` (`pnpm@12.11.2`). Foundry scripts automatically prepend `$HOME/.foundry/bin` to `PATH`.

```bash
pnpm install          # Install dependencies
pnpm dev              # Start unified Next.js frontend and API server
pnpm build            # Generate Prisma client, build Next.js app, and compile Foundry contracts
pnpm build:contracts  # Compile Solidity contracts (forge build --root contracts)
pnpm typecheck        # Run prisma generate && tsc --noEmit
pnpm test             # Run Vitest suite (test:app) and Foundry tests (test:contracts)
pnpm test:app         # Run Vitest tests (vitest run)
pnpm test:contracts   # Run Foundry contract tests (forge test --root contracts)
pnpm db:generate      # Regenerate Prisma client after schema edits
pnpm db:push          # Push Prisma schema to PostgreSQL
pnpm db:migrate       # Create and apply Prisma migrations in development
```

## Core Coding Conventions

- **Domain Language**: Name all entities, variables, endpoints, and contract constructs using the exact terms in [GLOSSARY.md](./GLOSSARY.md) (`Client`, `Assessor`, `Issuer`, `Registry`, `Matcher`, `Super Admin`, `mEURC`, `Credential`, `Job`, `Assessment Report`).
- **Server Actions & On-Demand Chain Synchronization**: Prefer Next.js Server Actions (`src/server/actions/*.ts`) over Route Handlers for client-to-server mutations and queries; keep Route Handlers (`src/app/api/...`) for endpoints requiring explicit HTTP status semantics (e.g., `401` session checks or health probes). Verify on-chain transactions by fetching receipts via `viem` upon client request, updating PostgreSQL via Prisma, and submitting `Matcher` transactions within the request lifecycle without background polling daemons.
- **Imports & Boundaries**:
  - Use the `@/*` path alias (mapped to `./src/*`) for imports across `src/` and `test/`.
  - Confine database access (`@/server/db`) and private keys (`MATCHER_PRIVATE_KEY`, `ISSUER_EDDSA_PRIVATE_KEY`, `REGISTRY_EDDSA_PRIVATE_KEY`, `SESSION_SECRET`) strictly to `src/server/` and `src/app/api/`. Prefix browser-accessible variables with `NEXT_PUBLIC_`.
  - Import the shared `prisma` singleton from `@/server/db` rather than instantiating new `PrismaClient` instances.
- **ZK & Bundler Interop**:
  - Keep `circomlibjs`, `ffjavascript`, `snarkjs`, `prisma`, and `@prisma/client` in `serverExternalPackages` in `next.config.ts`.
  - When resolving CommonJS files (such as `circomlib` circuits or `package.json`) from ESM modules or tests, use `createRequire(import.meta.url)` from `node:module`.
- **Solidity Style**:
  - Target `pragma solidity ^0.8.28;` and `cancun` EVM.
  - Use explicit named imports (`import {Symbol} from "@openzeppelin/contracts/...";` and `forge-std/Test.sol`).
  - Place Foundry tests in `contracts/test/<Name>.t.sol` with `test_` function prefixes.
- **Verification**:
  - Test Route Handlers directly in `test/*.test.ts` by importing and calling the exported HTTP method handlers (`GET`, `POST`, etc.).
  - Run both `pnpm typecheck` and `pnpm test` to confirm clean types, passing Vitest suites, and passing Foundry tests before completing work.
