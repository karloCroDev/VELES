# VELES (ProcjenaLink)

Web3 and Zero-Knowledge platform for certified vehicle and vessel damage assessment, matching **Clients** who report damage with verified **Assessors** while preserving credential privacy.

## Language

### Actors & Authorities

**Client**:
A vehicle or vessel owner (or policyholder) who posts a **Job** to request a certified damage inspection.
_Avoid_: User, customer, buyer, claimant

**Assessor**:
A certified damage inspection expert who proves their qualification via a **Credential** and inspects a **Client**'s damaged asset to produce an **Assessment Report**.
_Avoid_: Inspector, appraiser, worker, contractor

**Issuer**:
The certification authority that cryptographically signs an **Assessor**'s qualification **Credential**.
_Avoid_: Signer, admin, validator

**Registry**:
The vehicle and vessel registration authority that cryptographically attests to asset ownership and registration records, as well as the on-chain directory of active **Assessors**.
_Avoid_: Directory, whitelist, database

**Matcher**:
The automated coordinator that selects an eligible **Assessor** for an open **Job** based on location and certification status and records the assignment on-chain.
_Avoid_: Relayer, indexer, dispatcher

**Super Admin**:
The platform governance authority that verifies **Assessor** applications, operates the **Issuer** and simulated **Registry** in the MVP, arbitrates disputed **Jobs**, and configures on-chain platform parameters.
_Avoid_: Moderator, owner, operator

### Core Domain Concepts

**mEURC**:
The 6-decimal mock Euro stablecoin locked in escrow by a **Client** when posting a **Job** and distributed upon **Assessment Report** completion or dispute resolution.
_Avoid_: Token, coin, currency, USDC

**Credential**:
A cryptographic attestation signed by an **Issuer** or **Registry** that an **Assessor** or **Client** uses to generate a Zero-Knowledge proof without revealing underlying personal data on-chain.
_Avoid_: Certificate, badge, license, token

**Job**:
A damage assessment request created by a **Client** with escrowed payment, lifecycle state, and incident location, awaiting assignment to an **Assessor** and completion via an **Assessment Report**.
_Avoid_: Order, task, ticket, bounty

**Assessment Report**:
The immutable package of damage findings, photographs, and valuation submitted by the assigned **Assessor** to fulfill a **Job** and release escrowed funds.
_Avoid_: Review, submission, document, claim

## Notes

- **Asset categories** are bit indices 0–13 (`ASSET_CATEGORIES`), not the spec's 4-value mask. An **Assessor**'s certification is a bitmask over these indices, so **Matcher** eligibility must test `mask & (1 << category)`.
