# Blockchain Pipeline

This document explains how VELES moves data between the browser, the Next.js server, PostgreSQL, IPFS and the chain (Anvil or Sepolia). Read [GLOSSARY.md](../GLOSSARY.md) for domain terms and [ADR 0001](./adr/0001-unified-nextjs-single-repo.md) for why chain sync is request-driven.

## 1. Components

| Layer | What | Where |
|---|---|---|
| Contracts | `MockEURC` (6-decimal ERC20 with a faucet), `AssessorRegistry`, `JobMarket`, two Groth16 verifiers | [contracts/src/](../contracts/src/) |
| ZK circuits | `assessorCredential`, `ownershipCredential` (EdDSA-Poseidon over BabyJubJub) | [circuits/src/](../circuits/src/) |
| Browser | wagmi/RainbowKit wallet, snarkjs proving, AES-GCM encryption | [src/lib/zk.ts](../src/lib/zk.ts), [src/lib/job-encryption.ts](../src/lib/job-encryption.ts) |
| Server | SIWE session, EdDSA signing (Issuer and Registry), receipt verification, Matcher | [src/server/](../src/server/) |
| Off-chain storage | PostgreSQL (chain mirror plus secrets), IPFS through Pinata (ciphertext only) | [prisma/](../prisma/), [src/app/api/ipfs/route.ts](../src/app/api/ipfs/route.ts) |

There is no indexer and no event poller. The browser sends a transaction, then passes the `txHash` to a Server Action. The server fetches the receipt with viem (`getTransactionReceipt` + `parseEventLogs`), checks the event, and writes to PostgreSQL.

## 2. Architecture

```
                         ┌──────────────────────── BROWSER ────────────────────────┐
                         │  wallet (wagmi)   snarkjs prover    AES-GCM encrypt      │
                         │       │          (.wasm/.zkey from   (description,       │
                         │       │           public/circuits)   photos, report)     │
                         └───┬───┴──────────────┬───────────────────────┬───────────┘
              signed txs     │                  │ Server Actions        │ POST /api/ipfs
                             ▼                  ▼ (SIWE cookie)         ▼
 ┌──────────────── CHAIN (Anvil / Sepolia) ─┐  ┌──────── NEXT.JS SERVER ──────────┐   ┌──────┐
 │                                          │  │ siwe-session   issuer/registry   │──▶│Pinata│
 │  MockEURC ◀──escrow── JobMarket ──────┐  │  │                EdDSA signing     │   │ IPFS │
 │                        │  │ verify    │  │  │ jobs.ts / assessors.ts:          │   └──────┘
 │      OwnershipCredentialVerifier      │  │◀─│  getTransactionReceipt +         │
 │                        │              │  │  │  parseEventLogs / readContract   │
 │   isEligible / record* ▼              │  │  │ matcher.ts: publishWave tx       │
 │   AssessorRegistry ── verify ──▶      │  │◀─│  (MATCHER_PRIVATE_KEY)           │
 │      AssessorCredentialVerifier       │  │  └───────────────┬──────────────────┘
 └──────────────────────────────────────────┘                  ▼
                                                    PostgreSQL (Prisma): Job, JobWave,
                                                    JobInvite, Assessor, keys, location
```

### Roles

Roles use OpenZeppelin `AccessControl` and are granted in [Deploy.s.sol](../contracts/script/Deploy.s.sol).

- `SUPER_ADMIN`: sets category prices, fee, treasury and time windows; rotates the Issuer and Registry public keys; revokes Assessors; resolves disputes.
- `MATCHER`: the server wallet. It can only call `JobMarket.publishWave`.
- `JOB_MARKET`: lets `JobMarket` update the reputation counters (`completedJobs`, `disputedJobs`, `missedJobs`) in `AssessorRegistry`.

## 3. Assessor onboarding

```
Assessor           Server (Super Admin UI)              AssessorRegistry
   │ apply (licence, categories,                              │
   │  commitment=Poseidon(secret)) ──▶ DB: PENDING            │
   │                    approve: licenceHash computed,        │
   │                    Issuer EdDSA signs                    │
   │                    Poseidon(licenceHash,name,cats,       │
   │                             expiry,commitment)           │
   │◀── Credential ─────┘                                     │
   │ snarkjs proof: "valid Issuer signature, not expired,     │
   │   bound to my wallet"; nullifier=Poseidon(secret,1)      │
   │── register(proof) ───────────────────────────────────────▶ verify Groth16,
   │                                                          │ check Issuer key, proof age,
   │                                                          │ nullifier unused → active
   │── recordAssessorRegistrationAction(txHash) ─▶ receipt check: AssessorRegistered,
   │                                               name/categories match application → active=true
```

1. The Assessor submits an application with a Poseidon commitment to a private `assessorSecret`.
2. The Super Admin approves it. The server hashes the licence number and signs the Credential with the Issuer EdDSA key ([assessors.ts](../src/server/assessors.ts)).
3. The browser generates a Groth16 proof with the `assessorCredential` circuit.
4. The Assessor calls `AssessorRegistry.register(proof)`. The contract verifies the proof, the Issuer key, the proof age and the nullifier.
5. The browser calls `recordAssessorRegistrationAction(txHash)`. The server verifies the receipt and marks the Assessor active.

The licence number and `assessorSecret` never go on chain. Only `name`, `categories` (a 14-bit mask, see `ASSET_CATEGORIES`), `expiry` and the nullifier go on chain.

## 4. Job lifecycle

```
CLIENT                    SERVER                          JobMarket                 ASSESSOR
  │ Super Admin (as Registry) signed ownership Credential │
  │   Poseidon(vinHash,category,salt,Poseidon(wallet),expiry)
  │ encrypt desc+photos (AES) ─▶ /api/ipfs ─▶ CID          │
  │ ZK proof of ownership (vehicleCommitment = Poseidon(vinHash,salt))
  │ approve mEURC + postJob(cat, commitment, descHash, CID, summary, proof)
  │────────────────────────────────────────────────────────▶ verify proof, pull price
  │                                                       │ into escrow → OPEN
  │ recordPostedJobAction(txHash, location, AES key) ─▶   │
  │              receipt → JobPosted, client==session     │
  │              geocode, store key in DB                 │
  │              Matcher wave 1 (≤20 km): Merkle root of  │
  │              (jobId, assessor) ─ publishWave ────────▶ inviteRoot set
  │              e-mail invitees ─────────────────────────────────────────────────▶ │
  │              …wave 2 (≤50 km) after waveWindow, wave 3 openToAll…             │
  │                                                       │◀── acceptJob(id, merkleProof)
  │                                                       │  isEligible + proof → ASSIGNED
  │                                  getJobSecrets ◀───────────────────────────────│ (location + AES key)
  │                                                       │  inspect, encrypt report → IPFS
  │                                                       │◀── submitReport(hash, CID)
  │                   recordSubmittedReport (receipt) ◀──────────────────────────── │ (report key)
  │ getReportSecrets → decrypt report                     │ REPORT_SUBMITTED
  │ confirmJob ──────────────────────────────────────────▶ payout: Assessor = price − fee,
  │   (or openDispute → Super Admin resolveDispute(bps))  │ fee → treasury → COMPLETED
```

### What the server adds

The chain cannot do these three things, so the server does them:

1. **Secrets.** The server stores the AES keys and the incident location. It gives them only to the party that may see them: the assigned Assessor, the Job's Client, or the Super Admin while the Job is Disputed ([job-access.ts](../src/server/job-access.ts)).
2. **Geo matching.** The chain has no location data. The Matcher selects invitees by haversine distance (20 km, then 50 km, then everyone) and commits them as an OpenZeppelin `StandardMerkleTree` root over `(jobId, assessor)` leaves ([matcher.ts](../src/server/matcher.ts)).
3. **Mirror.** `readAndSyncJob` reads `JobMarket.getJob` and copies the status and the assigned Assessor into PostgreSQL. It never trusts the caller ([jobs.ts](../src/server/jobs.ts)).

### Request-driven Matcher

The Matcher has no background loop. Waves advance when:

- the Client records a posted Job (wave 1),
- the Client or an invited Assessor calls `advanceJobWavesAction`,
- an Assessor lists offers (`listAssessorOffers`, at most 5 waves per request).

A `JobWave` row with a unique `(onChainJobId, wave)` key works as a lock, so two concurrent requests cannot publish the same wave twice. If `publishWave` fails, the row is deleted and a later request retries.

## 5. On-chain state machine

```
                 cancelJob (full refund)
        ┌──────────────────────────────────────▶ CANCELLED
        │      expireJob (after acceptDeadline)
        ├──────────────────────────────────────▶ EXPIRED
 postJob│
 ──▶  OPEN ──acceptJob──▶ ASSIGNED ──submitReport──▶ REPORT_SUBMITTED
        ▲                    │                        │       │
        │ reclaimMissed(true)│ reclaimMissed(false)   │       │ confirmJob /
        └────────────────────┤ (missed reportDeadline)│       │ claimAutoRelease
                             ▼                        │       ▼ (after autoReleaseWindow)
                         CANCELLED          openDispute│   COMPLETED
                                                      ▼       ▲
                                                  DISPUTED ───┘ resolveDispute(assessorBps)
```

| Parameter | Demo default | Changed by |
|---|---|---|
| `waveWindow` | 1 min | `setWindows` (or `MATCHER_WAVE_WINDOW_SECONDS` server override) |
| `acceptWindow` | 5 min | `setWindows` |
| `reportWindow` | 3 min | `setWindows` |
| `autoReleaseWindow` | 2 min | `setWindows` |
| `feeBps` | 1000 (10%) | `setFee` |

The fee applies only to the Assessor's share. Client refunds are fee-free.

## 6. Trust model

- **Proof binding.** Each ZK proof has `wallet` as a public input. The contract fills it with `msg.sender`, so a stolen proof cannot be replayed from another wallet.
- **Proof freshness.** The `now` public input must be within `PROOF_MAX_AGE` of the block timestamp. A nullifier prevents reuse of an Assessor Credential proof.
- **Integrity.** `descriptionHash` and `reportHash` are keccak256 hashes of the ciphertext, stored on chain. Anyone can check the IPFS bytes against them.
- **Server writes to chain.** The server signs only `publishWave`, with `MATCHER_PRIVATE_KEY`. The user's wallet signs every other transaction.
- **Receipt checks.** Every `record*Action` verifies that the receipt succeeded, that the event came from the configured contract address, and that the event's actor matches the SIWE session address.
