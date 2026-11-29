# VELES (ProcjenaLink)

> **Certificirana procjena štete na vozilima i plovilima, bez posrednika i bez otkrivanja osobnih podataka.** VELES spaja vlasnike s najbližim certificiranim procjeniteljem. Certifikati i vlasništvo dokazuju se zero-knowledge dokazima, a isplata ide preko escrowa na Ethereumu.

Decentralizirana platforma koja **izravno spaja nezavisne certificirane procjenitelje šteta** s vlasnicima vozila i plovila kojima treba procjena štete. Radi na Ethereum **Sepolia** testnetu.

## Linkovi

| | |
|---|---|
| 🎥 **Loom video** | https://www.loom.com/share/74ff755435f94bce8f08c81e3b2aee52 |
| 📊 **Prezentacija** | _TODO: link na prezentaciju_ |
| 🎨 **Figma dizajn** | https://www.figma.com/design/mrpzucuspnATzz4xnJfLru/hackathon-web-3-app?node-id=28-258&t=T1z2VFF71PqzbBN9-1 |
| 💻 **Kod** | Cijeli kod je u ovom repozitoriju (frontend, backend, pametni ugovori, ZK krugovi). |
| 📄 **Demo scenarij** | [docs/demo-scenario.md](./docs/demo-scenario.md) |

## O čemu se radi

Danas vlasnik oštećenog vozila ili plovila teško dolazi do nezavisnog procjenitelja, a procjenitelj nema jednostavan način dokazati da je certificiran. VELES to rješava ovako:

- **Procjenitelj dokazuje certifikaciju zero-knowledge dokazom.** Super Admin ručno provjeri dokumente, platforma (Issuer) potpiše certifikat, a procjenitelj u browseru generira ZK dokaz. Lanac nikad ne vidi broj licence ni dokumente.
- **Klijent dokazuje vlasništvo vozila ili plovila ZK dokazom.** Certifikat izdaje (simulirani) Registar, a na lanac ne idu VIN, registracija ni identitet vlasnika.
- **Pametni ugovor drži novac u escrowu** (mock EUR stablecoin `mEURC`) i bilježi dodjelu posla.
- **Matching po blizini u valovima:** prvo procjenitelji unutar 20 km, zatim 50 km, zatim cijela Hrvatska. Pozvani dobiju e-mail, a posao dobiva **onaj tko prvi prihvati na lancu**.
- **Opis štete, slike i izvještaj su šifrirani (AES-256-GCM) na IPFS-u.** Na lancu su samo hash, CID i kratki javni sažetak.
- **Isplata uz automatsku naknadu platforme od 10 %.** Klijent potvrđuje izvještaj ili otvara spor. Bez spora isplata se može povući automatski nakon isteka roka. Spor rješava Super Admin (povrat, isplata ili podjela).

### Uloge

| Uloga | Što radi |
|---|---|
| **Client** (klijent) | Vlasnik vozila ili plovila. Objavljuje posao procjene uz ZK dokaz vlasništva i escrow. |
| **Assessor** (procjenitelj) | Certificirani procjenitelj. Registrira se ZK dokazom, prihvaća poslove i predaje izvještaje. |
| **Super Admin** | Validira i opoziva procjenitelje, rješava sporove, mijenja cjenik, naknadu i rokove. |
| **Registry** (simuliran) | Glumi MUP/CVH i lučku kapetaniju. Izdaje potpisane certifikate o vlasništvu. |
| **Matcher** (sustav) | Backend koji bira procjenitelje po udaljenosti i objavljuje valove pozivnica na lanac. |

Kanonski pojmovi su u [GLOSSARY.md](./GLOSSARY.md).

### Životni ciklus posla

`Open` → (`publishWave` 20 km → 50 km → HR) → `Assigned` → `ReportSubmitted` → `Completed`

Sporedni ishodi: `Cancelled` (klijent otkaže), `Expired` (nitko ne prihvati), `Disputed` (klijent otvori spor), ponovno otvaranje posla ako procjenitelj ne preda izvještaj na vrijeme.

## Tehnologije

| Tehnologija | Zašto |
|---|---|
| **Next.js 15 (App Router) + React 19** | Frontend i backend (Server Actions, Route Handlers) žive u jednoj aplikaciji, pa nema zasebnog servera za održavanje. |
| **TypeScript (strict)** | Isti tipovi dijele se između UI-ja, servera i ABI-ja ugovora, pa greške hvatamo pri kompajliranju. |
| **Tailwind CSS v4 + Radix UI** | Brzo slaganje UI-ja s pristupačnim gotovim komponentama (dijalozi, izbornici, tabovi). |
| **PostgreSQL (Neon) + Prisma** | Podaci koji ne smiju na lanac (kontakti, lokacije, ključevi za dešifriranje) spremaju se u tipiziranu relacijsku bazu. |
| **Solidity 0.8.28 + Foundry** | Escrow, registar procjenitelja i pravila posla moraju biti javno provjerljivi, a Foundry daje brze testove u samom Solidityju. |
| **OpenZeppelin Contracts** | Provjerene implementacije za `AccessControl`, `ReentrancyGuard`, `SafeERC20` i `MerkleProof`, umjesto vlastitog sigurnosnog koda. |
| **Ethereum Sepolia** | Besplatan javni testnet na kojem žiri može sve transakcije provjeriti na Etherscanu. |
| **Circom + snarkjs (Groth16)** | Mali krugovi i kratki dokazi koji se generiraju u browseru za par sekundi i jeftino provjeravaju na lancu. |
| **circomlib / circomlibjs (Poseidon, BabyJubJub EdDSA)** | Hash i potpisi prilagođeni ZK krugovima, pa je provjera potpisa unutar dokaza jeftina. |
| **viem + wagmi + RainbowKit** | viem čita transakcije i receipte na serveru, a wagmi i RainbowKit daju gotovo spajanje MetaMaska u browseru. |
| **SIWE (Sign-In with Ethereum)** | Prijava potpisom novčanika, bez lozinki, pa je identitet korisnika njegova adresa. |
| **Merkle tree (`@openzeppelin/merkle-tree`)** | Cijela lista pozvanih procjenitelja stane u jedan `bytes32` root na lancu, a svaki procjenitelj dokazuje da je pozvan. |
| **IPFS (Pinata)** | Šifrirani opisi, slike i izvještaji spremaju se decentralizirano, a na lancu ostaje samo CID. |
| **Resend** | Jednostavno slanje e-mail obavijesti procjeniteljima kad su pozvani u val. |
| **zod + react-hook-form** | Validacija ulaza na granici klijent–server i u formama s jednom shemom. |
| **Vitest** | Brzi testovi za server, API rute i generiranje ZK dokaza u istom TypeScript okruženju. |
| **Vercel** | Deploy Next.js aplikacije bez konfiguracije servera. |

## AI alati

Tijekom razvoja koristili smo ove AI alate:

- **Claude Code**
- **Antigravity**
- **OpenCode** (preko OpenRouter kredita)

## Pametni ugovori (Sepolia)

| Ugovor | Uloga | Adresa |
|---|---|---|
| `MockEURC` | ERC-20 (6 decimala) s `faucet()` za demo | `0x8ccA061aA9b425AD6f268A7D8c4A7D49c1A305E3` |
| `AssessorRegistry` | Registracija procjenitelja ZK dokazom, opoziv, brojači reputacije | `0x3B8b5B3f56931957Cd04cD923A0597C2552265F3` |
| `JobMarket` | Poslovi, escrow, valovi, prihvaćanje, izvještaji, sporovi, isplate | `0xfdAc1B3F3D80b7Ba07607bA0d70624033f6A23B6` |
| `AssessorCredentialVerifier` | Groth16 verifier za certifikat procjenitelja | `0xFE76e86f8Fa94db6389d4D012deBA561b25598a0` |
| `OwnershipCredentialVerifier` | Groth16 verifier za dokaz vlasništva | `0x294bff560a6513D29fd7bDe787b7C11172DA1C26` |

Izvor: [deployments/sepolia.json](./deployments/sepolia.json).

## Struktura repozitorija

- `src/app` — Next.js stranice (landing, klijent, procjenitelj, admin) i Route Handleri (`src/app/api/*`)
- `src/server` — Server-only moduli: Prisma, SIWE sesije, provjera receipta na lancu, Matcher, EdDSA potpisivanje
- `src/lib` — Zajednički tipovi, ABI-ji ugovora i kriptografski helperi
- `prisma` — Prisma shema za PostgreSQL
- `circuits` — Circom krugovi (`assessorCredential`, `ownershipCredential`) i build skripte
- `public/circuits` — Artefakti za generiranje dokaza u browseru (`.wasm`, `.zkey`)
- `contracts` — Foundry projekt (ugovori, testovi, deploy skripte)
- `test` — Vitest testovi za API rute, server i ZK krugove
- `docs` — ADR-ovi, opis blockchain toka i demo scenarij

Arhitektura je opisana u [docs/adr/0001-unified-nextjs-single-repo.md](./docs/adr/0001-unified-nextjs-single-repo.md), a demo u [docs/demo-scenario.md](./docs/demo-scenario.md).

## Pokretanje

### Preduvjeti

- Node.js >= 20 i pnpm
- PostgreSQL baza (`DATABASE_URL`)
- Foundry (`forge`, `anvil`, `cast`, obično u `~/.foundry/bin`)
- `circom` >= 2.2.0
- MetaMask s Sepolia ETH-om

### Naredbe

```bash
pnpm install        # Instalacija ovisnosti
pnpm db:generate    # Generiranje Prisma klijenta
pnpm db:push        # Primjena Prisma sheme na bazu
pnpm dev            # Pokretanje Next.js aplikacije (frontend + API)
pnpm build          # Prisma klijent, ZK krugovi, Next.js build i Foundry ugovori
pnpm typecheck      # Provjera tipova
pnpm test           # Vitest (API + krugovi) i Foundry testovi
pnpm deploy:sepolia # Deploy ugovora na Sepoliju
pnpm demo:seed      # Seed demo podataka
```
