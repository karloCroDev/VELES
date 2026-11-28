# Unified Next.js Single-Repo Architecture with Prisma and On-Demand Chain Sync

We collapsed the four-package `pnpm` workspace (`frontend`, `backend`, `circuits`, `shared`) and its standalone Express + SQLite server into a single root Next.js application backed by PostgreSQL via Prisma ORM, while co-locating Foundry (`contracts/`) and Circom (`circuits/`) at the repository root.

Instead of running a persistent background block-polling daemon (`watchContractEvent`) that breaks in serverless environments and across development hot-reloads, Next.js Server Actions (`src/server/actions/...`) and App Router Route Handlers (`src/app/api/...`) verify transaction receipts directly against the RPC node via `viem` when notified by the client, update PostgreSQL via Prisma, and execute **Matcher** transactions within the request lifecycle. Server Actions serve as the primary client-to-server interface, while Route Handlers expose HTTP status semantics (such as `401 Unauthorized` session checks and health probes) where raw HTTP endpoints are required.

## Consequences

- **Zero cross-origin friction**: Frontend pages, Server Actions, and `/api/*` Route Handlers share the same origin, eliminating CORS configuration and cross-port SIWE cookie issues.
- **Direct artifact flow**: Circom circuits (`circuits/`) compile browser proving artifacts directly into `public/circuits/` and Solidity verifiers directly into `contracts/src/`.
- **Deployment flexibility**: Using PostgreSQL + Prisma and request-driven receipt verification allows the application to run either as a standard Node server or on serverless platforms without relying on local disk persistence or background polling loops.
